import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type {
  ChangeEvent,
  ClipboardEvent as ReactClipboardEvent,
  CSSProperties,
  DragEvent as ReactDragEvent,
  FormEvent as ReactFormEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  SyntheticEvent,
} from 'react'
import {
  Check,
  CircleAlert,
  Copy,
  ImagePlus,
  Link,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react'
import { PALETTE_LIMITS } from '../config'
import { useTransientFlag } from '../hooks/useTransientFlag'
import { copyText } from '../lib/clipboard'
import { readableInk } from '../lib/color'
import { ImageDecodeError, decodeImageFile } from '../lib/imageDecode'
import {
  IMAGE_VARIATION_COUNT,
  ImageExtractionError,
  buildImageColorVariants,
  getVariantPalette,
} from '../lib/imageExtract'
import type { ImageColorVariants } from '../lib/imageExtract'
import {
  findColorLocations,
  normalizeImagePoint,
  sampleImagePixel,
  type ImagePoint,
} from '../lib/imagePicker'
import {
  IMAGE_ACCEPT_ATTR,
  MAX_IMAGE_FILE_BYTES,
  filesFromClipboard,
  hasFileDrag,
  pickImageFile,
  validateImageFile,
} from '../lib/imageFiles'
import {
  ImageUrlError,
  fetchImageFromUrl,
  filenameFromImageUrl,
  validateImageUrl,
} from '../lib/imageUrl'
import { arrangeExtraction } from '../lib/paletteState'
import type { ExtractedSlot, Swatch } from '../lib/paletteState'

interface ExtractImageDialogProps {
  /** File supplied by a toolbar-independent import (paste/drop), if any. */
  initialFile: File | null
  swatches: readonly Swatch[]
  onClose: () => void
  /** Returns true when the palette accepted and applied the colors. */
  onApply: (extractedColors: string[], targetCount: number) => boolean
}

interface CachedPixels {
  data: Uint8ClampedArray
  width: number
  height: number
}

type DialogStatus = 'empty' | 'loading' | 'ready'

type VariantComputation =
  | { model: ImageColorVariants; error: null }
  | { model: null; error: string }
  | null

type ChipStyle = CSSProperties & {
  '--swatch': string
  '--ink': string
}

type MarkerStyle = CSSProperties & {
  '--marker': string
  '--marker-ink': string
}

interface ManualColorEdit {
  hex: string
  location: ImagePoint
}

interface ArrangedSlotWithIndex extends ExtractedSlot {
  /** Index in the extracted image-color draft, or null for locked swatches. */
  extractedIndex: number | null
}

const EMPTY_COLORS: string[] = []
const MAX_MEGABYTES = Math.round(MAX_IMAGE_FILE_BYTES / (1024 * 1024))
const GENERIC_DECODE_ERROR = "Couldn't read that image. Try another PNG, JPEG, WebP, or GIF file."

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

interface PreviewColorChipProps {
  hex: string
  locked: boolean
  extractedIndex: number | null
  isActive: boolean
  isHighlighted: boolean
  onActivate: () => void
  onHighlight: (active: boolean) => void
  onCopied: (hex: string, ok: boolean) => void
}

function PreviewColorChip({
  hex,
  locked,
  extractedIndex,
  isActive,
  isHighlighted,
  onActivate,
  onHighlight,
  onCopied,
}: PreviewColorChipProps) {
  const [copied, flashCopied] = useTransientFlag(1400)
  const style: ChipStyle = { '--swatch': hex, '--ink': readableInk(hex) }
  const isImageColor = extractedIndex !== null && !locked

  const handleCopy = async () => {
    if (isImageColor) onActivate()
    const ok = await copyText(hex)
    if (ok) flashCopied()
    onCopied(hex, ok)
  }

  return (
    <button
      type="button"
      className={`extract-chip${locked ? ' extract-chip--locked' : ''}${isImageColor && isActive ? ' is-active' : ''}${isImageColor && isHighlighted ? ' is-highlighted' : ''}${copied ? ' is-copied' : ''}`}
      style={style}
      onClick={handleCopy}
      onFocus={() => {
        if (!isImageColor) return
        onActivate()
        onHighlight(true)
      }}
      onBlur={() => {
        if (isImageColor) onHighlight(false)
      }}
      onPointerEnter={() => {
        if (isImageColor) onHighlight(true)
      }}
      onPointerLeave={() => {
        if (isImageColor) onHighlight(false)
      }}
      aria-label={`Copy ${hex}${locked ? ' (locked color)' : ''}`}
      title={`Copy ${hex}`}
    >
      {locked && (
        <span className="extract-chip__badge" aria-hidden="true">
          <Lock size={11} strokeWidth={2.5} />
        </span>
      )}
      <span className="extract-chip__hex" aria-hidden="true">
        <span>{hex}</span>
        {copied ? (
          <Check size={12} strokeWidth={2.8} />
        ) : (
          <Copy size={11} strokeWidth={2.3} className="extract-chip__copy-icon" />
        )}
      </span>
    </button>
  )
}

export function ExtractImageDialog({
  initialFile,
  swatches,
  onClose,
  onApply,
}: ExtractImageDialogProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const descriptionId = `${baseId}-description`
  const sizeLabelId = `${baseId}-size-label`
  const variationId = `${baseId}-variation`
  const urlInputId = `${baseId}-url`
  const urlHintId = `${baseId}-url-hint`
  const urlErrorId = `${baseId}-url-error`

  const dialogRef = useRef<HTMLDialogElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const thumbUrlRef = useRef<string | null>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const markerDragRef = useRef<{ index: number; pointerId: number } | null>(null)
  const previewDragRef = useRef<number | null>(null)
  const jobRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const dragDepthRef = useRef(0)

  const lockedCount = swatches.filter((swatch) => swatch.locked).length
  const allLocked = swatches.length > 0 && lockedCount === swatches.length
  const minimumTarget = Math.max(PALETTE_LIMITS.min, lockedCount + 1)
  const maximumTarget = PALETTE_LIMITS.max
  const hasRoom = !allLocked && lockedCount < maximumTarget

  const [targetCount, setTargetCount] = useState(() =>
    clamp(swatches.length, minimumTarget, maximumTarget),
  )
  const [file, setFile] = useState<File | null>(initialFile)
  const [thumbUrl, setThumbUrl] = useState<string | null>(null)
  const [status, setStatus] = useState<DialogStatus>(initialFile ? 'loading' : 'empty')
  const [loadingLabel, setLoadingLabel] = useState<string | null>(initialFile?.name ?? null)
  const [urlInput, setUrlInput] = useState('')
  const [urlError, setUrlError] = useState<string | null>(null)
  const [decodeError, setDecodeError] = useState<string | null>(null)
  const [applyError, setApplyError] = useState<string | null>(null)
  const [pixels, setPixels] = useState<CachedPixels | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [copyAnnouncement, setCopyAnnouncement] = useState('')
  const [variationIndex, setVariationIndex] = useState(0)
  const [manualEdits, setManualEdits] = useState<Record<number, ManualColorEdit>>({})
  const [activeIndex, setActiveIndex] = useState(0)
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null)

  const extractedNeeded = targetCount - lockedCount

  const variantComputation = useMemo<VariantComputation>(() => {
    if (!pixels) return null
    try {
      return {
        model: buildImageColorVariants(pixels.data, pixels.width, pixels.height),
        error: null,
      }
    } catch (error) {
      return {
        model: null,
        error:
          error instanceof ImageExtractionError
            ? error.message
            : 'Could not extract colors from this image. Try another image.',
      }
    }
  }, [pixels])

  const variantModel = variantComputation?.model ?? null
  const variationCount = variantModel?.variants.length ?? IMAGE_VARIATION_COUNT
  const safeVariationIndex = clamp(variationIndex, 0, Math.max(0, variationCount - 1))

  const variantPalette = useMemo(() => {
    if (!variantModel || extractedNeeded < 1) return null
    return getVariantPalette(variantModel, safeVariationIndex, extractedNeeded)
  }, [extractedNeeded, safeVariationIndex, variantModel])

  const baseColors = variantPalette?.colors ?? EMPTY_COLORS
  const draftColors = useMemo(
    () => baseColors.map((hex, index) => manualEdits[index]?.hex ?? hex),
    [baseColors, manualEdits],
  )
  const baseLocations = useMemo(() => {
    if (!pixels || baseColors.length === 0) return []
    return findColorLocations(pixels.data, pixels.width, pixels.height, baseColors)
  }, [baseColors, pixels])
  const draftLocations = draftColors.map(
    (_hex, index) => manualEdits[index]?.location ?? baseLocations[index] ?? null,
  )
  const safeActiveIndex =
    extractedNeeded > 0 ? clamp(activeIndex, 0, extractedNeeded - 1) : 0
  const hasManualEdits = Object.keys(manualEdits).length > 0

  const arranged = useMemo<ArrangedSlotWithIndex[]>(() => {
    if (draftColors.length === 0) return []
    const slots = arrangeExtraction(swatches, draftColors, targetCount)
    let extractedCursor = 0
    return slots.map((slot) => {
      if (slot.locked) return { ...slot, extractedIndex: null }
      const extractedIndex = extractedCursor
      extractedCursor += 1
      return { ...slot, extractedIndex }
    })
  }, [draftColors, swatches, targetCount])

  const markers = useMemo(
    () =>
      draftLocations.flatMap((location, index) => {
        if (!location || !draftColors[index]) return []
        return [{ index, hex: draftColors[index], location }]
      }),
    [draftColors, draftLocations],
  )

  const extractionError = variantComputation?.error ?? null
  const errorMessage = decodeError ?? extractionError ?? applyError
  const showResult =
    status === 'ready' &&
    pixels !== null &&
    !decodeError &&
    !extractionError &&
    variantModel !== null &&
    variantPalette !== null &&
    draftColors.length === extractedNeeded &&
    arranged.length === targetCount &&
    arranged.length > 0
  const canApply = hasRoom && showResult
  const synthesizedCount = variantPalette?.synthesizedCount ?? 0

  // Open the native modal dialog and block file drops outside the panel from
  // navigating the page away. Runs once per dialog session.
  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog) {
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal()
      } else {
        dialog.setAttribute('open', '')
      }
    }

    const preventFileNavigation = (event: DragEvent) => {
      if (hasFileDrag(event.dataTransfer)) event.preventDefault()
    }
    window.addEventListener('dragover', preventFileNavigation)
    window.addEventListener('drop', preventFileNavigation)

    return () => {
      window.removeEventListener('dragover', preventFileNavigation)
      window.removeEventListener('drop', preventFileNavigation)
      if (dialog && typeof dialog.close === 'function' && dialog.open) {
        dialog.close()
      }
    }
  }, [])

  const releaseThumbUrl = useCallback(() => {
    if (thumbUrlRef.current && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(thumbUrlRef.current)
    }
    thumbUrlRef.current = null
    setThumbUrl(null)
  }, [])

  const startJob = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    const job = ++jobRef.current

    setPixels(null)
    setDecodeError(null)
    setUrlError(null)
    setApplyError(null)
    setCopyAnnouncement('')
    setVariationIndex(0)
    setManualEdits({})
    setActiveIndex(0)
    setHighlightedIndex(null)
    markerDragRef.current = null
    previewDragRef.current = null
    dragDepthRef.current = 0
    setIsDragging(false)
    releaseThumbUrl()
    return job
  }, [releaseThumbUrl])

  // Invalidate in-flight decoding/fetching and release the thumbnail URL on unmount.
  useEffect(
    () => () => {
      jobRef.current += 1
      abortRef.current?.abort()
      abortRef.current = null
      if (thumbUrlRef.current && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(thumbUrlRef.current)
      }
      thumbUrlRef.current = null
    },
    [],
  )

  const loadFile = useCallback(
    async (nextFile: File) => {
      const job = startJob()

      setFile(nextFile)
      setLoadingLabel(nextFile.name)

      const issue = validateImageFile(nextFile)
      if (issue) {
        setStatus('empty')
        setDecodeError(issue.message)
        return
      }

      if (typeof URL.createObjectURL === 'function') {
        const url = URL.createObjectURL(nextFile)
        thumbUrlRef.current = url
        setThumbUrl(url)
      }

      setStatus('loading')
      try {
        const decoded = await decodeImageFile(nextFile)
        if (jobRef.current !== job) return
        setPixels({ data: decoded.pixels, width: decoded.width, height: decoded.height })
        setStatus('ready')
      } catch (error) {
        if (jobRef.current !== job) return
        setStatus('empty')
        setDecodeError(error instanceof ImageDecodeError ? error.message : GENERIC_DECODE_ERROR)
        releaseThumbUrl()
      }
    },
    [releaseThumbUrl, startJob],
  )

  const loadFromUrl = useCallback(
    async (rawUrl: string) => {
      const trimmed = rawUrl.trim()
      const job = startJob()
      const controller = new AbortController()
      abortRef.current = controller

      setFile(null)
      setLoadingLabel(filenameFromImageUrl(new URL(trimmed)))
      setUrlInput(trimmed)
      setStatus('loading')

      try {
        const fetched = await fetchImageFromUrl(trimmed, { signal: controller.signal })
        if (jobRef.current !== job) return
        abortRef.current = null

        setFile(fetched.file)
        setLoadingLabel(fetched.filename)
        if (typeof URL.createObjectURL === 'function') {
          const url = URL.createObjectURL(fetched.file)
          thumbUrlRef.current = url
          setThumbUrl(url)
        }

        const decoded = await decodeImageFile(fetched.file)
        if (jobRef.current !== job) return
        setPixels({ data: decoded.pixels, width: decoded.width, height: decoded.height })
        setStatus('ready')
      } catch (error) {
        if (jobRef.current !== job) return
        abortRef.current = null
        setStatus('empty')
        setFile(null)
        releaseThumbUrl()
        if (error instanceof ImageUrlError) {
          if (error.code !== 'aborted') setUrlError(error.message)
        } else if (error instanceof ImageDecodeError) {
          setDecodeError(error.message)
        } else {
          setDecodeError(GENERIC_DECODE_ERROR)
        }
      }
    },
    [releaseThumbUrl, startJob],
  )

  useEffect(() => {
    if (!initialFile) return
    let cancelled = false
    // Defer the async load out of the effect body; the initial state already
    // shows the loading view while this runs.
    const timer = window.setTimeout(() => {
      if (!cancelled) void loadFile(initialFile)
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [initialFile, loadFile])

  const closeDialog = useCallback(() => {
    jobRef.current += 1
    abortRef.current?.abort()
    abortRef.current = null
    markerDragRef.current = null
    previewDragRef.current = null
    const dialog = dialogRef.current
    if (dialog && typeof dialog.close === 'function' && dialog.open) {
      dialog.close()
    }
    releaseThumbUrl()
    onClose()
  }, [onClose, releaseThumbUrl])

  const browseForImage = () => fileInputRef.current?.click()

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (selected) void loadFile(selected)
  }

  const handleUrlSubmit = (event: ReactFormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const issue = validateImageUrl(urlInput)
    if (issue) {
      setUrlError(issue.message)
      setApplyError(null)
      return
    }
    setUrlError(null)
    void loadFromUrl(urlInput)
  }

  const handleDialogCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault()
    closeDialog()
  }

  const handleDialogClick = (event: ReactMouseEvent<HTMLDialogElement>) => {
    // Clicks on the backdrop target the dialog element itself (the panel fills it).
    if (event.target === event.currentTarget) closeDialog()
  }

  const handleDialogPaste = (event: ReactClipboardEvent<HTMLDialogElement>) => {
    const files = filesFromClipboard(event.clipboardData)
    if (files.length === 0) return
    const picked = pickImageFile(files) ?? files[0]
    if (!picked) return
    event.preventDefault()
    void loadFile(picked)
  }

  const handleDragEnter = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasFileDrag(event.dataTransfer)) return
    event.preventDefault()
    dragDepthRef.current += 1
    setIsDragging(true)
  }

  const handleDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasFileDrag(event.dataTransfer)) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = () => {
    if (dragDepthRef.current === 0) return
    dragDepthRef.current -= 1
    if (dragDepthRef.current === 0) setIsDragging(false)
  }

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasFileDrag(event.dataTransfer)) return
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = 0
    setIsDragging(false)

    const dropped = event.dataTransfer?.files
    const picked = pickImageFile(dropped) ?? dropped?.[0] ?? null
    if (picked) void loadFile(picked)
  }

  const resetManualState = () => {
    setManualEdits({})
    setActiveIndex(0)
    setHighlightedIndex(null)
    setApplyError(null)
    markerDragRef.current = null
    previewDragRef.current = null
  }

  const changeTarget = (delta: number) => {
    setTargetCount((current) => clamp(current + delta, minimumTarget, maximumTarget))
    resetManualState()
  }

  const changeVariation = (nextIndex: number) => {
    setVariationIndex(clamp(nextIndex, 0, Math.max(0, variationCount - 1)))
    resetManualState()
  }

  const applySample = useCallback(
    (index: number, point: ImagePoint) => {
      if (!pixels || index < 0 || index >= extractedNeeded) return
      const hex = sampleImagePixel(pixels.data, pixels.width, pixels.height, point)
      if (!hex) return
      setApplyError(null)
      setManualEdits((current) => ({
        ...current,
        [index]: { hex, location: point },
      }))
      setActiveIndex(index)
    },
    [extractedNeeded, pixels],
  )

  const sampleAtClientPoint = useCallback(
    (index: number, clientX: number, clientY: number) => {
      const rect = previewRef.current?.getBoundingClientRect()
      if (!rect) return
      const point = normalizeImagePoint(clientX, clientY, rect)
      if (point) applySample(index, point)
    },
    [applySample],
  )

  const handlePreviewPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!showResult || !pixels || extractedNeeded < 1) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('.extract-marker')) return
    event.preventDefault()
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      // Pointer capture is an enhancement; click sampling still works.
    }
    previewDragRef.current = event.pointerId
    sampleAtClientPoint(safeActiveIndex, event.clientX, event.clientY)
  }

  const handlePreviewPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (previewDragRef.current !== event.pointerId) return
    event.preventDefault()
    sampleAtClientPoint(safeActiveIndex, event.clientX, event.clientY)
  }

  const endPreviewDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (previewDragRef.current === event.pointerId) previewDragRef.current = null
  }

  const handleMarkerPointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      // Pointer capture is an enhancement; dragging still works over the marker.
    }
    markerDragRef.current = { index, pointerId: event.pointerId }
    setActiveIndex(index)
    setHighlightedIndex(index)
    setApplyError(null)
  }

  const handleMarkerPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = markerDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    event.preventDefault()
    event.stopPropagation()
    sampleAtClientPoint(drag.index, event.clientX, event.clientY)
  }

  const endMarkerDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (markerDragRef.current?.pointerId === event.pointerId) {
      markerDragRef.current = null
    }
  }

  const handleApply = () => {
    if (!canApply || draftColors.length === 0) return
    if (onApply(draftColors, targetCount)) {
      closeDialog()
    } else {
      setApplyError("Couldn't apply these colors. Try adjusting the palette size.")
    }
  }

  const handleCopied = useCallback((hex: string, ok: boolean) => {
    setCopyAnnouncement(ok ? `Copied ${hex}` : `Couldn't copy ${hex}`)
  }, [])

  const summary =
    lockedCount > 0
      ? `${lockedCount} locked · ${extractedNeeded} from image`
      : `${extractedNeeded} ${extractedNeeded === 1 ? 'color' : 'colors'} from image`

  const urlForm = (
    <form className="extract-url" onSubmit={handleUrlSubmit} noValidate>
      <label htmlFor={urlInputId} className="extract-url__label">
        Image URL
      </label>
      <div className="extract-url__row">
        <input
          id={urlInputId}
          className="extract-url__input"
          type="url"
          inputMode="url"
          enterKeyHint="go"
          placeholder="https://example.com/photo.jpg"
          value={urlInput}
          onChange={(event) => {
            setUrlInput(event.currentTarget.value)
            if (urlError) setUrlError(null)
          }}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={urlError ? true : undefined}
          aria-describedby={urlError ? `${urlHintId} ${urlErrorId}` : urlHintId}
        />
        <button type="submit" className="extract-url__submit">
          <Link size={14} strokeWidth={2.3} aria-hidden="true" />
          <span>Load</span>
        </button>
      </div>
      <p id={urlHintId} className="extract-url__hint">
        Fetched directly from the image host, which must allow cross-origin access.
      </p>
      {urlError && (
        <p id={urlErrorId} className="extract-url__error" role="alert">
          <CircleAlert size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>{urlError}</span>
        </p>
      )}
    </form>
  )

  return (
    <dialog
      ref={dialogRef}
      className="extract-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={handleDialogCancel}
      onClick={handleDialogClick}
      onPaste={handleDialogPaste}
    >
      <div
        className={`extract-dialog__panel${isDragging ? ' is-dragging' : ''}`}
        aria-busy={status === 'loading'}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {isDragging && (
          <div className="extract-dialog__drop-overlay" aria-hidden="true">
            <ImagePlus size={24} strokeWidth={2} />
            <span>Drop to extract colors</span>
          </div>
        )}

        <header className="extract-dialog__header">
          <div className="extract-dialog__heading">
            <h2 id={titleId} className="extract-dialog__title">
              Extract colors from image
            </h2>
            <p id={descriptionId} className="extract-dialog__subtitle">
              Processed in your browser — images are never uploaded.
            </p>
          </div>
          <button
            type="button"
            className="extract-dialog__close"
            onClick={closeDialog}
            aria-label="Close image extraction"
            title="Close"
          >
            <X size={18} strokeWidth={2.3} aria-hidden="true" />
          </button>
        </header>

        <input
          ref={fileInputRef}
          className="extract-dialog__file-input"
          type="file"
          accept={IMAGE_ACCEPT_ATTR}
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleFileInput}
        />

        <div className="extract-dialog__body">
          {errorMessage && status !== 'loading' && (
            <div className="extract-dialog__alert" role="alert">
              <CircleAlert size={16} strokeWidth={2.2} aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {status === 'loading' ? (
            <div className="extract-dialog__loading" role="status">
              <span className="extract-dialog__spinner" aria-hidden="true" />
              <span>Analyzing image…</span>
              {loadingLabel && (
                <span className="extract-dialog__loading-file">{loadingLabel}</span>
              )}
            </div>
          ) : showResult && variantModel && variantPalette ? (
            <>
              <div className="extract-dialog__source">
                <div className="extract-dialog__source-info">
                  <span className="extract-dialog__filename" title={file?.name}>
                    {file?.name ?? 'Image'}
                  </span>
                  <button type="button" className="extract-dialog__replace" onClick={browseForImage}>
                    <RefreshCw size={13} strokeWidth={2.2} aria-hidden="true" />
                    <span>Choose another image</span>
                  </button>
                </div>
              </div>

              {urlForm}

              <div className="extract-dialog__preview-stage">
                <div
                  ref={previewRef}
                  className="extract-preview"
                  onPointerDown={handlePreviewPointerDown}
                  onPointerMove={handlePreviewPointerMove}
                  onPointerUp={endPreviewDrag}
                  onPointerCancel={endPreviewDrag}
                  onLostPointerCapture={endPreviewDrag}
                >
                  {thumbUrl ? (
                    <img
                      className="extract-preview__image"
                      src={thumbUrl}
                      alt={`Source image preview for ${file?.name ?? 'image'}`}
                      draggable={false}
                    />
                  ) : pixels ? (
                    <div
                      className="extract-preview__placeholder"
                      style={{ aspectRatio: `${pixels.width} / ${pixels.height}` }}
                      aria-hidden="true"
                    >
                      <ImagePlus size={24} strokeWidth={2} />
                    </div>
                  ) : null}
                  {markers.map((marker) => {
                    const isActive = marker.index === safeActiveIndex
                    const isHighlighted = marker.index === highlightedIndex
                    const markerStyle: MarkerStyle = {
                      '--marker': marker.hex,
                      '--marker-ink': readableInk(marker.hex),
                      left: `${marker.location.x * 100}%`,
                      top: `${marker.location.y * 100}%`,
                    }
                    return (
                      <button
                        key={marker.index}
                        type="button"
                        className={`extract-marker${isActive ? ' is-active' : ''}${isHighlighted ? ' is-highlighted' : ''}`}
                        style={markerStyle}
                        aria-label={`Image color ${marker.index + 1} marker, ${marker.hex}`}
                        title={`Drag to sample image color ${marker.index + 1} (${marker.hex})`}
                        onPointerDown={(event) => handleMarkerPointerDown(event, marker.index)}
                        onPointerMove={handleMarkerPointerMove}
                        onPointerUp={endMarkerDrag}
                        onPointerCancel={endMarkerDrag}
                        onLostPointerCapture={endMarkerDrag}
                        onFocus={() => {
                          setActiveIndex(marker.index)
                          setHighlightedIndex(marker.index)
                        }}
                        onBlur={() =>
                          setHighlightedIndex((current) =>
                            current === marker.index ? null : current,
                          )
                        }
                        onPointerEnter={() => setHighlightedIndex(marker.index)}
                        onPointerLeave={() =>
                          setHighlightedIndex((current) =>
                            current === marker.index ? null : current,
                          )
                        }
                      >
                        <span aria-hidden="true">{marker.index + 1}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
              <p className="extract-dialog__picker-hint">
                Drag a marker or click the image to sample into the active image color.
              </p>

              <div className="extract-dialog__controls">
                <span id={sizeLabelId} className="extract-dialog__size-label">
                  Palette size
                </span>
                <div className="extract-stepper" role="group" aria-labelledby={sizeLabelId}>
                  <button
                    type="button"
                    className="extract-stepper__button"
                    onClick={() => changeTarget(-1)}
                    disabled={targetCount <= minimumTarget}
                    aria-label="Decrease palette size"
                  >
                    <Minus size={15} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                  <span className="extract-stepper__value" aria-live="polite" aria-atomic="true">
                    {targetCount}
                  </span>
                  <button
                    type="button"
                    className="extract-stepper__button"
                    onClick={() => changeTarget(1)}
                    disabled={targetCount >= maximumTarget}
                    aria-label="Increase palette size"
                  >
                    <Plus size={15} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </div>
                <span className="extract-dialog__summary">{summary}</span>
              </div>

              <div className="extract-dialog__variation">
                <label htmlFor={variationId} className="extract-dialog__size-label">
                  Variation
                </label>
                <input
                  id={variationId}
                  className="extract-variation__slider"
                  type="range"
                  min={1}
                  max={variationCount}
                  step={1}
                  value={safeVariationIndex + 1}
                  onChange={(event) => changeVariation(Number(event.currentTarget.value) - 1)}
                  aria-valuetext={`Variation ${safeVariationIndex + 1} of ${variationCount}`}
                />
                <span className="extract-dialog__variation-value" aria-hidden="true">
                  {safeVariationIndex + 1} / {variationCount}
                </span>
              </div>

              <div className="extract-dialog__preview-header">
                <span className="extract-dialog__section-label">Resulting palette</span>
                <div className="extract-dialog__preview-tools">
                  {hasManualEdits && (
                    <button
                      type="button"
                      className="extract-dialog__reset-edits"
                      onClick={() => {
                        setManualEdits({})
                        setActiveIndex(0)
                        setHighlightedIndex(null)
                        setApplyError(null)
                      }}
                    >
                      <RotateCcw size={12} strokeWidth={2.3} aria-hidden="true" />
                      <span>Reset edits</span>
                    </button>
                  )}
                  <span className="extract-dialog__preview-hint">Click a color to copy its hex</span>
                </div>
              </div>
              <div className="extract-dialog__preview" aria-label="Resulting palette preview">
                {arranged.map((slot, index) => {
                  const extractedIndex = slot.extractedIndex
                  return (
                    <PreviewColorChip
                      key={`${slot.source}-${index}-${slot.locked ? 'locked' : 'image'}`}
                      hex={slot.hex}
                      locked={slot.locked}
                      extractedIndex={extractedIndex}
                      isActive={extractedIndex !== null && extractedIndex === safeActiveIndex}
                      isHighlighted={
                        extractedIndex !== null && extractedIndex === highlightedIndex
                      }
                      onActivate={() => {
                        if (extractedIndex !== null) {
                          setActiveIndex(extractedIndex)
                          setApplyError(null)
                        }
                      }}
                      onHighlight={(active) =>
                        setHighlightedIndex((current) =>
                          active ? extractedIndex : current === extractedIndex ? null : current,
                        )
                      }
                      onCopied={handleCopied}
                    />
                  )
                })}
              </div>

              {synthesizedCount > 0 && (
                <p className="extract-dialog__note">
                  Limited colors in the image — added tonal variations.
                </p>
              )}

              <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                {copyAnnouncement}
              </span>
            </>
          ) : (
            <div className="extract-dialog__empty">
              <button
                type="button"
                className="extract-dialog__dropzone"
                onClick={browseForImage}
                aria-label={errorMessage ? 'Choose another image' : 'Browse for an image'}
              >
                <span className="extract-dialog__dropzone-icon" aria-hidden="true">
                  <ImagePlus size={22} strokeWidth={2} />
                </span>
                <span className="extract-dialog__dropzone-title">
                  {errorMessage ? 'Choose another image' : 'Drop an image here, or click to browse'}
                </span>
                <span className="extract-dialog__dropzone-hint">
                  PNG, JPEG, WebP, or GIF · up to {MAX_MEGABYTES} MB
                </span>
              </button>
              <p className="extract-dialog__paste-hint">
                Tip: paste an image from your clipboard with Ctrl/Cmd+V.
              </p>
              {urlForm}
            </div>
          )}
        </div>

        <footer className="extract-dialog__footer">
          <button type="button" className="extract-button extract-button--ghost" onClick={closeDialog}>
            Cancel
          </button>
          <button
            type="button"
            className="extract-button extract-button--primary"
            onClick={handleApply}
            disabled={!canApply}
          >
            Apply to palette
          </button>
        </footer>
      </div>
    </dialog>
  )
}
