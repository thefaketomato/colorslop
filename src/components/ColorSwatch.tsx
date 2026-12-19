import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, KeyboardEvent } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  GripVertical,
  Lock,
  LockOpen,
  Pipette,
  SunMoon,
  Trash2,
} from 'lucide-react'
import { PALETTE_LIMITS } from '../config'
import { useTransientFlag } from '../hooks/useTransientFlag'
import { normalizeHex, readableInk } from '../lib/color'
import { copyText } from '../lib/clipboard'
import { simulateColorVision, type ColorVisionMode } from '../lib/colorVision'
import type { Swatch } from '../lib/paletteState'

interface ColorSwatchProps {
  swatch: Swatch
  index: number
  total: number
  canRemove: boolean
  visionMode: ColorVisionMode
  isDragging: boolean
  onToggleLock: (id: string) => void
  onColorChange: (id: string, hex: string) => void
  onColorPreview: (id: string, hex: string, recordHistory: boolean) => void
  onColorCommit: (id: string, hex: string) => void
  onRemove: (id: string) => void
  onMove: (id: string, delta: -1 | 1) => void
  onOpenRamp: (id: string, trigger: HTMLButtonElement | null) => void
  onNotify: (message: string) => void
}

type SwatchStyle = CSSProperties & {
  '--swatch': string
  '--ink': string
}

export function ColorSwatch({
  swatch,
  index,
  total,
  canRemove,
  visionMode,
  isDragging,
  onToggleLock,
  onColorChange,
  onColorPreview,
  onColorCommit,
  onRemove,
  onMove,
  onOpenRamp,
  onNotify,
}: ColorSwatchProps) {
  // Simulation is view-only: the swatch background uses the simulated color
  // while hex labels, editing, copying, and state all keep the original hex.
  const displayHex = simulateColorVision(swatch.hex, visionMode)
  const ink = readableInk(displayHex)
  const [isEditing, setIsEditing] = useState(false)
  const [draft, setDraft] = useState(swatch.hex)
  const [error, setError] = useState<string | null>(null)
  const [copied, flashCopied] = useTransientFlag(1600)

  const inputRef = useRef<HTMLInputElement>(null)
  const hexButtonRef = useRef<HTMLButtonElement>(null)
  const cancelledRef = useRef(false)
  const restoreFocusRef = useRef(false)
  const pickerRef = useRef<HTMLInputElement>(null)
  const pickerActiveRef = useRef(false)

  // Focus and select the hex field when editing starts; return focus to the
  // hex button when the edit is finished with the keyboard.
  useEffect(() => {
    if (isEditing) {
      const input = inputRef.current
      input?.focus()
      input?.select()
      return
    }
    if (restoreFocusRef.current) {
      restoreFocusRef.current = false
      hexButtonRef.current?.focus()
    }
  }, [isEditing])

  // Keep the hidden native picker aligned with the current color.
  useEffect(() => {
    const input = pickerRef.current
    if (input) input.value = swatch.hex.toLowerCase()
  }, [swatch.hex])

  // Native pickers emit `input` continuously while dragging and `change` when
  // closed. Preview live, but capture only one undo snapshot per session.
  useEffect(() => {
    const input = pickerRef.current
    if (!input) return

    const handleInput = () => {
      const hex = normalizeHex(input.value)
      if (!hex) return
      const isFirst = !pickerActiveRef.current
      pickerActiveRef.current = true
      onColorPreview(swatch.id, hex, isFirst)
    }

    const handleChange = () => {
      const hex = normalizeHex(input.value)
      if (hex) {
        if (pickerActiveRef.current) {
          onColorCommit(swatch.id, hex)
        } else {
          onColorChange(swatch.id, hex)
        }
      }
      pickerActiveRef.current = false
    }

    input.addEventListener('input', handleInput)
    input.addEventListener('change', handleChange)
    return () => {
      input.removeEventListener('input', handleInput)
      input.removeEventListener('change', handleChange)
    }
  }, [swatch.id, onColorPreview, onColorChange, onColorCommit])

  const startEditing = () => {
    cancelledRef.current = false
    restoreFocusRef.current = false
    setDraft(swatch.hex)
    setError(null)
    setIsEditing(true)
  }

  const finishEditing = (restoreFocus: boolean) => {
    restoreFocusRef.current = restoreFocus
    setError(null)
    setIsEditing(false)
  }

  const commitDraft = (): boolean => {
    const hex = normalizeHex(draft)
    if (!hex) {
      setError('Invalid hex')
      return false
    }
    if (hex !== swatch.hex) onColorChange(swatch.id, hex)
    return true
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (commitDraft()) finishEditing(true)
  }

  const handleEditorBlur = () => {
    if (cancelledRef.current) return
    // Valid drafts commit once; invalid drafts are discarded when focus leaves
    // (Enter keeps the field open so the inline error can be corrected).
    commitDraft()
    finishEditing(false)
  }

  const handleEditorKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      cancelledRef.current = true
      setDraft(swatch.hex)
      finishEditing(true)
    }
  }

  const handleDraftChange = (value: string) => {
    setDraft(value)
    if (error && normalizeHex(value)) setError(null)
  }

  const handleCopy = async () => {
    const ok = await copyText(swatch.hex)
    if (ok) {
      flashCopied()
      onNotify(`Copied ${swatch.hex}`)
    } else {
      onNotify("Couldn't copy to clipboard")
    }
  }

  const lockLabel = swatch.locked ? 'Unlock color' : 'Lock color'
  const style: SwatchStyle = {
    '--swatch': displayHex,
    '--ink': ink,
  }
  const errorId = `hex-error-${swatch.id}`
  const canMoveLeft = index > 0
  const canMoveRight = index < total - 1

  const handleReorderKeyDown = (
    event: KeyboardEvent<HTMLElement>,
    allowPlainArrows: boolean,
  ) => {
    if (event.defaultPrevented) return
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
    const isPlainArrow = allowPlainArrows && !event.altKey && !event.ctrlKey && !event.metaKey
    const isAltArrow = event.altKey && !event.ctrlKey && !event.metaKey
    if (!isPlainArrow && !isAltArrow) return

    let delta: -1 | 1 | null = null
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') delta = -1
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') delta = 1
    if (delta === null) return
    if ((delta === -1 && !canMoveLeft) || (delta === 1 && !canMoveRight)) {
      event.preventDefault()
      return
    }
    event.preventDefault()
    event.stopPropagation()
    onMove(swatch.id, delta)
  }

  return (
    <div
      className={`swatch${swatch.locked ? ' swatch--locked' : ''}${isDragging ? ' is-dragging' : ''}`}
      style={style}
      role="group"
      aria-label={`Color ${index + 1} of ${total}: ${swatch.hex}${swatch.locked ? ', locked' : ''}`}
      data-swatch-id={swatch.id}
      data-vision={visionMode === 'off' ? undefined : visionMode}
      onKeyDown={(event) => handleReorderKeyDown(event, false)}
    >
      <div className="swatch__reorder">
        <button
          type="button"
          className="swatch__drag-handle"
          aria-label={`Drag to reorder color ${swatch.hex}`}
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
          title="Drag to reorder · Arrow keys move"
          onKeyDown={(event) => {
            event.stopPropagation()
            handleReorderKeyDown(event, true)
          }}
        >
          <GripVertical size={16} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <div className="swatch__move-controls">
          <button
            type="button"
            className="swatch__move-button"
            onClick={() => onMove(swatch.id, -1)}
            disabled={!canMoveLeft}
            aria-label={`Move color ${swatch.hex} left`}
            title="Move left"
          >
            <ChevronLeft size={15} strokeWidth={2.4} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="swatch__move-button"
            onClick={() => onMove(swatch.id, 1)}
            disabled={!canMoveRight}
            aria-label={`Move color ${swatch.hex} right`}
            title="Move right"
          >
            <ChevronRight size={15} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="swatch__inner">
        {isEditing ? (
          <form className="hex-editor" onSubmit={handleSubmit} noValidate>
            <input
              ref={inputRef}
              className="hex-editor__input"
              type="text"
              value={draft}
              onChange={(event) => handleDraftChange(event.target.value)}
              onBlur={handleEditorBlur}
              onKeyDown={handleEditorKeyDown}
              aria-label={`Hex code for color ${index + 1}`}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={12}
            />
            {error && (
              <span id={errorId} className="hex-editor__error" role="alert">
                {error}
              </span>
            )}
          </form>
        ) : (
          <button
            ref={hexButtonRef}
            type="button"
            className="swatch__hex"
            onClick={startEditing}
            title="Edit hex code"
            aria-label={`Edit color ${swatch.hex}`}
          >
            {swatch.hex}
          </button>
        )}

        <div className="swatch__actions">
          <button
            type="button"
            className={`swatch-action${swatch.locked ? ' is-active' : ''}`}
            onClick={() => onToggleLock(swatch.id)}
            aria-pressed={swatch.locked}
            aria-label={`${lockLabel} ${swatch.hex}`}
            title={lockLabel}
          >
            {swatch.locked ? (
              <Lock size={17} strokeWidth={2.3} aria-hidden="true" />
            ) : (
              <LockOpen size={17} strokeWidth={2.1} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className={`swatch-action${copied ? ' is-active' : ''}`}
            onClick={handleCopy}
            aria-label={`Copy ${swatch.hex}`}
            title={copied ? 'Copied!' : 'Copy hex code'}
          >
            {copied ? (
              <Check size={17} strokeWidth={2.6} aria-hidden="true" />
            ) : (
              <Copy size={16} strokeWidth={2.1} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className="swatch-action"
            onClick={() => {
              // Every picker session starts a fresh undo snapshot.
              pickerActiveRef.current = false
              pickerRef.current?.click()
            }}
            aria-label={`Open color picker for ${swatch.hex}`}
            title="Open color picker"
          >
            <Pipette size={17} strokeWidth={2.1} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="swatch-action swatch__ramp-trigger"
            data-ramp-trigger={swatch.id}
            onClick={(event) => onOpenRamp(swatch.id, event.currentTarget)}
            aria-label={`Open shade and tint ramp for ${swatch.hex}`}
            aria-haspopup="dialog"
            title="Shade & tint ramp"
          >
            <SunMoon size={17} strokeWidth={2.1} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="swatch-action"
            onClick={() => onRemove(swatch.id)}
            disabled={!canRemove}
            aria-label={`Remove color ${swatch.hex}`}
            title={
              canRemove
                ? 'Remove color'
                : `At least ${PALETTE_LIMITS.min} colors are required`
            }
          >
            <Trash2 size={16} strokeWidth={2.1} aria-hidden="true" />
          </button>
        </div>

        <input
          ref={pickerRef}
          className="color-input"
          type="color"
          aria-hidden="true"
          tabIndex={-1}
          defaultValue={swatch.hex.toLowerCase()}
        />
      </div>
    </div>
  )
}
