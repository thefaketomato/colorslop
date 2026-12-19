import { useCallback, useEffect, useId, useRef } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { Info, Lock, RotateCcw, X } from 'lucide-react'
import {
  ADJUSTMENT_LIMITS,
  type AdjustmentOffsets,
} from '../lib/adjustments'

/** DOM id shared with the toolbar trigger's aria-controls. */
export const ADJUSTMENTS_SIDEBAR_ID = 'palette-adjustments-sidebar'

interface PaletteAdjustmentsProps {
  offsets: AdjustmentOffsets
  swatchCount: number
  unlockedCount: number
  allLocked: boolean
  hasChanges: boolean
  onChange: (offsets: AdjustmentOffsets) => void
  onApply: () => boolean
  onReset: () => void
  onCancel: () => void
  triggerRef: RefObject<HTMLButtonElement | null>
}

type ControlKey = keyof AdjustmentOffsets

interface AdjustmentControl {
  key: ControlKey
  label: string
  hint: string
}

const CONTROLS: readonly AdjustmentControl[] = [
  {
    key: 'hue',
    label: 'Hue',
    hint: 'Rotate hues around the color wheel; ±180° wraps.',
  },
  {
    key: 'saturation',
    label: 'Saturation',
    hint: 'Relative chroma; -100 removes color.',
  },
  {
    key: 'brightness',
    label: 'Brightness',
    hint: 'Lightness offset, clamped back into sRGB.',
  },
  {
    key: 'temperature',
    label: 'Temperature',
    hint: 'Cool toward blue/cyan (-) or warm toward yellow/orange (+).',
  },
]

function formatAdjustmentValue(key: ControlKey, value: number): string {
  const signed = value > 0 ? `+${value}` : String(value)
  return key === 'hue' ? `${signed}°` : signed
}

function adjustmentValueText(key: ControlKey, value: number): string {
  if (key === 'hue') return `${value} degrees`
  if (key === 'temperature') {
    if (value === 0) return 'neutral'
    return `${value > 0 ? 'warm' : 'cool'} ${Math.abs(value)}`
  }
  return String(value)
}

export function PaletteAdjustments({
  offsets,
  swatchCount,
  unlockedCount,
  allLocked,
  hasChanges,
  onChange,
  onApply,
  onReset,
  onCancel,
  triggerRef,
}: PaletteAdjustmentsProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const panelRef = useRef<HTMLElement>(null)

  const hasDraft =
    offsets.hue !== 0 ||
    offsets.saturation !== 0 ||
    offsets.brightness !== 0 ||
    offsets.temperature !== 0
  const lockedCount = Math.max(0, swatchCount - unlockedCount)

  // Focus the scrollable panel when it opens; shortcuts still work while the
  // non-editable container itself has focus.
  useEffect(() => {
    panelRef.current?.focus()
  }, [])

  const handleClose = useCallback(() => {
    onCancel()
    triggerRef.current?.focus()
  }, [onCancel, triggerRef])

  // Escape closes the docked sidebar when focus is inside it, on the trigger,
  // or on the page itself. Pickers and other layers keep their own Escape.
  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target
      const isRelevant =
        target instanceof Node &&
        (panelRef.current?.contains(target) === true ||
          triggerRef.current === target ||
          target === document.body)
      if (!isRelevant) return
      event.preventDefault()
      event.stopPropagation()
      handleClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [handleClose, triggerRef])

  const handleApply = () => {
    const applied = onApply()
    if (applied) panelRef.current?.focus()
  }

  const handleSliderKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    key: ControlKey,
    value: number,
  ) => {
    if (allLocked || event.defaultPrevented) return
    const limits = ADJUSTMENT_LIMITS[key]
    const pageStep = Math.max(1, Math.round((limits.max - limits.min) / 10))
    let next: number | null = null
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        next = value + 1
        break
      case 'ArrowLeft':
      case 'ArrowDown':
        next = value - 1
        break
      case 'PageUp':
        next = value + pageStep
        break
      case 'PageDown':
        next = value - pageStep
        break
      case 'Home':
        next = limits.min
        break
      case 'End':
        next = limits.max
        break
      default:
        return
    }
    event.preventDefault()
    const clamped = Math.min(limits.max, Math.max(limits.min, next))
    if (clamped !== value) onChange({ ...offsets, [key]: clamped })
  }

  const statusText = allLocked
    ? 'All colors locked'
    : hasChanges
      ? 'Preview — not applied yet'
      : hasDraft
        ? 'No visible change'
        : 'No pending changes'

  return (
    <aside
      id={ADJUSTMENTS_SIDEBAR_ID}
      ref={panelRef}
      className="insights-sidebar adjustments-sidebar"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="insights-panel__header adjustments-panel__header">
        <div className="insights-panel__heading">
          <h2 id={titleId} className="insights-panel__title">
            Palette adjustments
          </h2>
          <p className="insights-panel__subtitle">
            {allLocked
              ? 'All colors locked'
              : `${unlockedCount} of ${swatchCount} ${swatchCount === 1 ? 'color' : 'colors'} adjustable`}
          </p>
        </div>
        <button
          type="button"
          className="insights-panel__close"
          onClick={handleClose}
          aria-label="Close palette adjustments"
        >
          <X size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </header>

      <div className="adjustments-panel__body">
        <p className="adjustments-preview-note">
          <Info size={15} strokeWidth={2.1} aria-hidden="true" />
          <span>
            Live preview only — changes are not saved to the URL or local storage until
            you apply them.
          </span>
        </p>

        {allLocked ? (
          <p className="adjustments-locked-hint">
            <Lock size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>All colors are locked. Unlock a color on the palette to adjust it.</span>
          </p>
        ) : (
          lockedCount > 0 && (
            <p className="adjustments-locked-note">
              <Lock size={13} strokeWidth={2.2} aria-hidden="true" />
              <span>
                {lockedCount} locked {lockedCount === 1 ? 'color stays' : 'colors stay'}{' '}
                unchanged.
              </span>
            </p>
          )
        )}

        <div className="adjustments-controls">
          {CONTROLS.map((control) => {
            const inputId = `${baseId}-${control.key}`
            const hintId = `${baseId}-${control.key}-hint`
            const outputId = `${baseId}-${control.key}-value`
            const value = offsets[control.key]
            const limits = ADJUSTMENT_LIMITS[control.key]
            return (
              <div
                key={control.key}
                className={`adjustment-control adjustment-control--${control.key}${
                  allLocked ? ' is-disabled' : ''
                }`}
              >
                <div className="adjustment-control__head">
                  <label htmlFor={inputId} className="adjustment-control__label">
                    {control.label}
                  </label>
                  <output
                    id={outputId}
                    htmlFor={inputId}
                    className="adjustment-control__value"
                  >
                    {formatAdjustmentValue(control.key, value)}
                  </output>
                </div>
                <input
                  id={inputId}
                  className="adjustment-slider"
                  type="range"
                  min={limits.min}
                  max={limits.max}
                  step={1}
                  value={value}
                  disabled={allLocked}
                  aria-valuetext={adjustmentValueText(control.key, value)}
                  aria-describedby={hintId}
                  onChange={(event) => {
                    const next = Number(event.target.value)
                    onChange({ ...offsets, [control.key]: next })
                  }}
                  onKeyDown={(event) => handleSliderKeyDown(event, control.key, value)}
                />
                <p id={hintId} className="adjustment-control__hint">
                  {control.hint}
                </p>
              </div>
            )
          })}
        </div>
      </div>

      <footer className="insights-panel__footer adjustments-panel__footer">
        <span className="insights-panel__footnote">{statusText}</span>
        <div className="adjustments-panel__actions">
          <button
            type="button"
            className="adjustment-button"
            onClick={onReset}
            disabled={!hasDraft || allLocked}
          >
            <RotateCcw size={13} strokeWidth={2.3} aria-hidden="true" />
            <span>Reset</span>
          </button>
          <button type="button" className="adjustment-button" onClick={handleClose}>
            Cancel
          </button>
          <button
            type="button"
            className="adjustment-button adjustment-button--primary"
            onClick={handleApply}
            disabled={allLocked || !hasChanges}
          >
            Apply
          </button>
        </div>
      </footer>
    </aside>
  )
}
