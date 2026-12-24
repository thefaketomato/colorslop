import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, KeyboardEvent } from 'react'
import {
  Anchor,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  GripVertical,
  Lock,
  LockOpen,
  Pencil,
  Trash2,
} from 'lucide-react'
import { PALETTE_LIMITS } from '../config'
import { useTransientFlag } from '../hooks/useTransientFlag'
import { normalizeHex, readableInk } from '../lib/color'
import { colorNameForHex } from '../lib/colorNames'
import { copyText } from '../lib/clipboard'
import {
  colorVisionLabel,
  simulateColorVision,
  type ColorVisionMode,
} from '../lib/colorVision'
import type { Swatch } from '../lib/paletteState'

interface ColorSwatchProps {
  swatch: Swatch
  index: number
  total: number
  stacked: boolean
  canRemove: boolean
  visionMode: ColorVisionMode
  isAnchor: boolean
  isDragging: boolean
  onToggleLock: (id: string) => void
  onColorChange: (id: string, hex: string) => void
  onRemove: (id: string) => void
  onMove: (id: string, delta: -1 | 1) => void
  onOpenColorEditor: (id: string, trigger: HTMLButtonElement | null) => void
  onNotify: (message: string) => void
  focusWithSpaceGuard: (trigger: HTMLElement | null) => void
  showColorNames: boolean
}

type SwatchStyle = CSSProperties & {
  '--swatch': string
  '--ink': string
}

export function ColorSwatch({
  swatch,
  index,
  total,
  stacked,
  canRemove,
  visionMode,
  isAnchor,
  isDragging,
  onToggleLock,
  onColorChange,
  onRemove,
  onMove,
  onOpenColorEditor,
  onNotify,
  focusWithSpaceGuard,
  showColorNames,
}: ColorSwatchProps) {
  // Simulation is view-only until Apply: the swatch background and ink use the
  // simulated color, dual values show original + the active effect name, and
  // editing/copying original values plus palette state keep the original hex.
  const isSimulating = visionMode !== 'off'
  const visionLabel = colorVisionLabel(visionMode)
  const visionName = visionLabel.toLowerCase()
  const displayHex = simulateColorVision(swatch.hex, visionMode)
  const ink = readableInk(displayHex)
  const [isEditing, setIsEditing] = useState(false)
  const [draft, setDraft] = useState(swatch.hex)
  const [error, setError] = useState<string | null>(null)
  const [copied, flashCopied] = useTransientFlag(1600)
  const [alteredCopied, flashAlteredCopied] = useTransientFlag(1600)

  const inputRef = useRef<HTMLInputElement>(null)
  const hexButtonRef = useRef<HTMLButtonElement>(null)
  const cancelledRef = useRef(false)
  const restoreFocusRef = useRef(false)

  // Focus and select the hex field when editing starts; return focus to the
  // hex button when the edit is finished with the keyboard. Arm the shared
  // Space guard so the next Space generates instead of reopening the editor.
  useEffect(() => {
    if (isEditing) {
      const input = inputRef.current
      input?.focus()
      input?.select()
      return
    }
    if (restoreFocusRef.current) {
      restoreFocusRef.current = false
      focusWithSpaceGuard(hexButtonRef.current)
    }
  }, [isEditing, focusWithSpaceGuard])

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
      onNotify(isSimulating ? `Copied original ${swatch.hex}` : `Copied ${swatch.hex}`)
    } else {
      onNotify("Couldn't copy to clipboard")
    }
  }

  const handleCopyAltered = async () => {
    const ok = await copyText(displayHex)
    if (ok) {
      flashAlteredCopied()
      onNotify(`Copied ${visionName} ${displayHex}`)
    } else {
      onNotify("Couldn't copy to clipboard")
    }
  }

  const lockLabel = swatch.locked ? 'Unlock color' : 'Lock color'
  const nameHex = (isEditing ? normalizeHex(draft) : null) ?? swatch.hex
  const colorName = useMemo(
    () => (showColorNames ? colorNameForHex(nameHex) : null),
    [showColorNames, nameHex],
  )
  const style: SwatchStyle = {
    '--swatch': displayHex,
    '--ink': ink,
  }
  const errorId = `hex-error-${swatch.id}`
  const canMovePrevious = index > 0
  const canMoveNext = index < total - 1
  const movePreviousLabel = stacked ? 'up' : 'left'
  const moveNextLabel = stacked ? 'down' : 'right'
  const MovePreviousIcon = stacked ? ChevronUp : ChevronLeft
  const MoveNextIcon = stacked ? ChevronDown : ChevronRight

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
    if ((delta === -1 && !canMovePrevious) || (delta === 1 && !canMoveNext)) {
      event.preventDefault()
      return
    }
    event.preventDefault()
    event.stopPropagation()
    onMove(swatch.id, delta)
  }

  const stateSuffix = `${swatch.locked ? ', locked' : ''}${isAnchor ? ', harmony anchor' : ''}`
  const groupLabel = isSimulating
    ? `Color ${index + 1} of ${total}: ${swatch.hex} original, ${displayHex} ${visionName}${stateSuffix}`
    : `Color ${index + 1} of ${total}: ${swatch.hex}${stateSuffix}`

  const originalControl = isEditing ? (
    <form className="hex-editor" onSubmit={handleSubmit} noValidate>
      <input
        ref={inputRef}
        className="hex-editor__input"
        type="text"
        value={draft}
        onChange={(event) => handleDraftChange(event.target.value)}
        onBlur={handleEditorBlur}
        onKeyDown={handleEditorKeyDown}
        aria-label={
          isSimulating
            ? `Original hex code for color ${index + 1}`
            : `Hex code for color ${index + 1}`
        }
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
      title={isSimulating ? 'Edit original hex code' : 'Edit hex code'}
      aria-label={
        isSimulating
          ? `Edit original color ${swatch.hex}`
          : `Edit color ${swatch.hex}`
      }
    >
      {swatch.hex}
    </button>
  )

  return (
    <div
      className={`swatch${swatch.locked ? ' swatch--locked' : ''}${isDragging ? ' is-dragging' : ''}`}
      style={style}
      role="group"
      aria-label={groupLabel}
      data-swatch-id={swatch.id}
      data-vision={isSimulating ? visionMode : undefined}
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
            disabled={!canMovePrevious}
            aria-label={`Move color ${swatch.hex} ${movePreviousLabel}`}
            title={`Move ${movePreviousLabel}`}
          >
            <MovePreviousIcon size={15} strokeWidth={2.4} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="swatch__move-button"
            onClick={() => onMove(swatch.id, 1)}
            disabled={!canMoveNext}
            aria-label={`Move color ${swatch.hex} ${moveNextLabel}`}
            title={`Move ${moveNextLabel}`}
          >
            <MoveNextIcon size={15} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="swatch__inner">
        <div className="swatch__color-info">
          {showColorNames && colorName ? (
            <span className="swatch__name" title={colorName}>
              {colorName}
            </span>
          ) : null}
          {isSimulating ? (
            <div className="swatch__vision-values">
              <div className="swatch__vision-row swatch__vision-row--original">
                <span className="swatch__vision-label">Original</span>
                {originalControl}
              </div>
              <div className="swatch__vision-row swatch__vision-row--altered">
                <span className="swatch__vision-label">{visionLabel}</span>
                <button
                  type="button"
                  className={`swatch__hex swatch__hex--altered${alteredCopied ? ' is-copied' : ''}`}
                  onClick={handleCopyAltered}
                  aria-label={`Copy ${visionName} color ${displayHex}`}
                  title={alteredCopied ? 'Copied!' : `Copy ${visionName} hex code`}
                >
                  {displayHex}
                </button>
              </div>
            </div>
          ) : (
            originalControl
          )}
        </div>

        <div className="swatch__actions">
          <span className="swatch__lock-wrap">
            <button
              type="button"
              className={`swatch-action${swatch.locked ? ' is-active' : ''}`}
              onClick={() => onToggleLock(swatch.id)}
              aria-pressed={swatch.locked}
              aria-label={`${lockLabel} ${swatch.hex}`}
              title={isAnchor ? `${lockLabel} · Harmony anchor` : lockLabel}
            >
              {swatch.locked ? (
                <Lock size={17} strokeWidth={2.3} aria-hidden="true" />
              ) : (
                <LockOpen size={17} strokeWidth={2.1} aria-hidden="true" />
              )}
            </button>
            {isAnchor && (
              <span className="swatch__anchor-badge" aria-hidden="true">
                <Anchor size={10} strokeWidth={2.5} />
              </span>
            )}
          </span>

          <button
            type="button"
            className={`swatch-action${copied ? ' is-active' : ''}`}
            onClick={handleCopy}
            aria-label={isSimulating ? `Copy original ${swatch.hex}` : `Copy ${swatch.hex}`}
            title={
              copied
                ? 'Copied!'
                : isSimulating
                  ? 'Copy original hex code'
                  : 'Copy hex code'
            }
          >
            {copied ? (
              <Check size={17} strokeWidth={2.6} aria-hidden="true" />
            ) : (
              <Copy size={16} strokeWidth={2.1} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className="swatch-action swatch__editor-trigger"
            data-editor-trigger={swatch.id}
            onClick={(event) => onOpenColorEditor(swatch.id, event.currentTarget)}
            aria-label={`Open color editor for ${swatch.hex}`}
            aria-haspopup="dialog"
            title="Edit color"
          >
            <Pencil size={16} strokeWidth={2.1} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="swatch-action"
            data-remove-swatch={swatch.id}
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
      </div>
    </div>
  )
}
