import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type {
  ChangeEvent,
  ClipboardEvent as ReactClipboardEvent,
  CSSProperties,
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  SyntheticEvent,
} from 'react'
import { Check, CircleAlert, Copy, Dices, ImagePlus, Lock, Minus, Plus, RefreshCw, X } from 'lucide-react'
import { PALETTE_LIMITS } from '../config'
import { useTransientFlag } from '../hooks/useTransientFlag'
import { copyText } from '../lib/clipboard'
import { readableInk } from '../lib/color'
import { ImageDecodeError, decodeImageFile } from '../lib/imageDecode'
import {
  DEFAULT_EXTRACTION_SEED,
  ImageExtractionError,
  MAX_EXTRACTION_SEED,
  extractPaletteFromRgba,
} from '../lib/imageExtract'
import type { ExtractedPalette } from '../lib/imageExtract'
import {
  IMAGE_ACCEPT_ATTR,
  MAX_IMAGE_FILE_BYTES,
  filesFromClipboard,
  hasFileDrag,
  pickImageFile,
  validateImageFile,
} from '../lib/imageFiles'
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

type ExtractionComputation =
  | { palette: ExtractedPalette; error: null }
  | { palette: null; error: string }
  | null

type ChipStyle = CSSProperties & {
  '--swatch': string
  '--ink': string
}

const EMPTY_COLORS: string[] = []
const MAX_MEGABYTES = Math.round(MAX_IMAGE_FILE_BYTES / (1024 * 1024))
const GENERIC_DECODE_ERROR = "Couldn't read that image. Try another PNG, JPEG, WebP, or GIF file."

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Parses a decimal seed input; returns null for blanks, non-digits, or out-of-range values. */
function parseSeedInput(value: string): number | null {
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const parsed = Number(trimmed)
  if (!Number.isSafeInteger(parsed) || parsed > MAX_EXTRACTION_SEED) return null
  return parsed
}

interface PreviewColorChipProps {
  hex: string
  locked: boolean
  onCopied: (hex: string, ok: boolean) => void
}

function PreviewColorChip({ hex, locked, onCopied }: PreviewColorChipProps) {
  const [copied, flashCopied] = useTransientFlag(1400)
  const style: ChipStyle = { '--swatch': hex, '--ink': readableInk(hex) }

  const handleCopy = async () => {
    const ok = await copyText(hex)
    if (ok) flashCopied()
    onCopied(hex, ok)
  }

  return (
    <button
      type="button"
      className={`extract-chip${locked ? ' extract-chip--locked' : ''}${copied ? ' is-copied' : ''}`}
      style={style}
      onClick={handleCopy}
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
  const seedInputId = `${baseId}-seed`

  const dialogRef = useRef<HTMLDialogElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const thumbUrlRef = useRef<string | null>(null)
  const jobRef = useRef(0)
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
  const [decodeError, setDecodeError] = useState<string | null>(null)
  const [applyError, setApplyError] = useState<string | null>(null)
  const [seed, setSeed] = useState(DEFAULT_EXTRACTION_SEED)
  const [seedText, setSeedText] = useState(() => String(DEFAULT_EXTRACTION_SEED))
  const [pixels, setPixels] = useState<CachedPixels | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [copyAnnouncement, setCopyAnnouncement] = useState('')

  const extractedNeeded = targetCount - lockedCount
  const seedInputInvalid = parseSeedInput(seedText) === null

  const extraction = useMemo<ExtractionComputation>(() => {
    if (!pixels || extractedNeeded < 1) return null
    try {
      return {
        palette: extractPaletteFromRgba(pixels.data, pixels.width, pixels.height, {
          count: extractedNeeded,
          seed,
        }),
        error: null,
      }
    } catch (error) {
      return {
        palette: null,
        error:
          error instanceof ImageExtractionError
            ? error.message
            : 'Could not extract colors from this image. Try another image.',
      }
    }
  }, [pixels, extractedNeeded, seed])

  const extractedColors = extraction?.palette?.colors ?? EMPTY_COLORS

  const arranged = useMemo<ExtractedSlot[]>(() => {
    if (extractedColors.length === 0) return []
    return arrangeExtraction(swatches, extractedColors, targetCount)
  }, [swatches, extractedColors, targetCount])

  const extractionError = extraction?.error ?? null
  const errorMessage = decodeError ?? extractionError ?? applyError
  const showResult =
    status === 'ready' &&
    pixels !== null &&
    !decodeError &&
    !extractionError &&
    extraction?.palette != null &&
    arranged.length === targetCount &&
    arranged.length > 0
  const canApply = hasRoom && showResult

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

  // Invalidate in-flight decoding and release the thumbnail URL on unmount.
  useEffect(
    () => () => {
      jobRef.current += 1
      if (thumbUrlRef.current && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(thumbUrlRef.current)
      }
      thumbUrlRef.current = null
    },
    [],
  )

  const loadFile = useCallback(async (nextFile: File) => {
    const job = ++jobRef.current

    setFile(nextFile)
    setPixels(null)
    setDecodeError(null)
    setApplyError(null)
    setCopyAnnouncement('')
    dragDepthRef.current = 0
    setIsDragging(false)

    if (thumbUrlRef.current && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(thumbUrlRef.current)
    }
    thumbUrlRef.current = null
    setThumbUrl(null)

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
      if (thumbUrlRef.current && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(thumbUrlRef.current)
      }
      thumbUrlRef.current = null
      setThumbUrl(null)
    }
  }, [])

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
    const dialog = dialogRef.current
    if (dialog && typeof dialog.close === 'function' && dialog.open) {
      dialog.close()
    }
    if (thumbUrlRef.current && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(thumbUrlRef.current)
      thumbUrlRef.current = null
    }
    onClose()
  }, [onClose])

  const browseForImage = () => fileInputRef.current?.click()

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (selected) void loadFile(selected)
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

  const changeTarget = (delta: number) => {
    setApplyError(null)
    setTargetCount((current) => clamp(current + delta, minimumTarget, maximumTarget))
  }

  const handleSeedChange = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.value
    setSeedText(value)
    setApplyError(null)
    const parsed = parseSeedInput(value)
    if (parsed !== null) setSeed(parsed)
  }

  const commitSeedInput = () => {
    const parsed = parseSeedInput(seedText)
    if (parsed === null) {
      setSeedText(String(seed))
      return
    }
    setSeed(parsed)
    setSeedText(String(parsed))
  }

  const handleSeedKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    commitSeedInput()
  }

  const handleRandomizeSeed = () => {
    setApplyError(null)
    const rolled = Math.floor(Math.random() * (MAX_EXTRACTION_SEED + 1)) >>> 0
    const next = rolled === seed ? (seed + 1) >>> 0 : rolled
    setSeed(next)
    setSeedText(String(next))
  }

  const handleApply = () => {
    if (!canApply || !extraction?.palette) return
    if (onApply(extraction.palette.colors, targetCount)) {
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
              {file && <span className="extract-dialog__loading-file">{file.name}</span>}
            </div>
          ) : showResult && extraction?.palette ? (
            <>
              <div className="extract-dialog__source">
                {thumbUrl ? (
                  <img className="extract-dialog__thumb" src={thumbUrl} alt="" />
                ) : (
                  <span className="extract-dialog__thumb extract-dialog__thumb--placeholder">
                    <ImagePlus size={20} strokeWidth={2} aria-hidden="true" />
                  </span>
                )}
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

              <div className="extract-dialog__controls">
                <div className="extract-dialog__control">
                  <span id={sizeLabelId} className="extract-dialog__control-label">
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
                </div>
                <div className="extract-dialog__control">
                  <label htmlFor={seedInputId} className="extract-dialog__control-label">
                    Seed
                  </label>
                  <div className="extract-seed">
                    <input
                      id={seedInputId}
                      className="extract-seed__input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      value={seedText}
                      onChange={handleSeedChange}
                      onBlur={commitSeedInput}
                      onKeyDown={handleSeedKeyDown}
                      aria-invalid={seedInputInvalid || undefined}
                      title="Same image and seed always produce the same colors"
                    />
                    <button
                      type="button"
                      className="extract-seed__randomize"
                      onClick={handleRandomizeSeed}
                      aria-label="Randomize seed"
                      title="Randomize seed"
                    >
                      <Dices size={15} strokeWidth={2.3} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <span className="extract-dialog__summary">{summary}</span>
              </div>

              <div className="extract-dialog__preview-header">
                <span className="extract-dialog__section-label">Resulting palette</span>
                <span className="extract-dialog__preview-hint">Click a color to copy its hex</span>
              </div>
              <div className="extract-dialog__preview" aria-label="Resulting palette preview">
                {arranged.map((slot, index) => (
                  <PreviewColorChip
                    key={`${slot.source}-${index}-${slot.hex}`}
                    hex={slot.hex}
                    locked={slot.locked}
                    onCopied={handleCopied}
                  />
                ))}
              </div>

              {extraction.palette.synthesizedCount > 0 && (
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
