import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { Info, Lock, RotateCcw, X } from 'lucide-react'
import {
  ADJUSTMENT_LIMITS,
  type AdjustmentOffsets,
} from '../lib/adjustments'
import { hexToRgb, rgbToHsv, type Hsv } from '../lib/color'
import type { Swatch } from '../lib/paletteState'
import {
  ColorMapChart,
  ColorMapLegend,
  type ColorMapMarker,
} from './ColorMap'

/** DOM id shared with the toolbar trigger's aria-controls. */
export const ADJUSTMENTS_SIDEBAR_ID = 'palette-adjustments-sidebar'

interface PaletteAdjustmentsProps {
  offsets: AdjustmentOffsets
  /** Preview swatches (committed colors plus the active adjustment draft). */
  swatches: readonly Swatch[]
  pinnedSwatchIds: readonly string[]
  swatchCount: number
  unlockedCount: number
  allLocked: boolean
  hasDraft: boolean
  hasChanges: boolean
  onChange: (offsets: AdjustmentOffsets) => void
  onSwatchColorChange: (swatchId: string, hsv: Hsv) => void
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
    hint: 'Rotates hue in OKLCH at constant OKLCH lightness and chroma (gamut-mapped as needed); ±180° wraps. HSV saturation/value can shift with hue.',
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

function adjustmentValueText(key: ControlKey, value: number): string {
  if (key === 'hue') return `${value} degrees`
  if (key === 'temperature') {
    if (value === 0) return 'neutral'
    return `${value > 0 ? 'warm' : 'cool'} ${Math.abs(value)}`
  }
  return String(value)
}

interface AdjustmentValueInputProps {
  id: string
  controlKey: ControlKey
  value: number
  min: number
  max: number
  label: string
  describedBy: string
  disabled: boolean
  onChange: (value: number) => void
}

function clampAdjustmentValue(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}

function AdjustmentValueInput({
  id,
  controlKey,
  value,
  min,
  max,
  label,
  describedBy,
  disabled,
  onChange,
}: AdjustmentValueInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  // Keep the uncontrolled number field in sync with slider/Reset/Apply
  // changes, without overwriting what the user is actively typing.
  useEffect(() => {
    const input = inputRef.current
    if (!input || document.activeElement === input) return
    const next = String(value)
    if (input.value !== next) input.value = next
  }, [value])

  // Apply a typed value only when Enter is pressed (or via spinbutton step
  // keys). Invalid/empty drafts revert to the current committed offset.
  const applyCurrent = () => {
    const input = inputRef.current
    if (!input) return
    const raw = input.value.trim()
    const parsed = raw === '' ? Number.NaN : Number(raw)
    const next = Number.isFinite(parsed)
      ? clampAdjustmentValue(parsed, min, max)
      : clampAdjustmentValue(value, min, max)
    input.value = String(next)
    if (next !== value) onChange(next)
  }

  const revertCurrent = () => {
    const input = inputRef.current
    if (input) input.value = String(clampAdjustmentValue(value, min, max))
  }

  return (
    <input
      ref={inputRef}
      id={id}
      className="adjustment-control__value-input"
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={1}
      defaultValue={value}
      disabled={disabled}
      aria-label={`${label} value`}
      aria-valuetext={adjustmentValueText(controlKey, value)}
      aria-describedby={describedBy}
      title={`Enter exact ${label.toLowerCase()} value (${min} to ${max}), then press Enter`}
      autoComplete="off"
      onBlur={revertCurrent}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          applyCurrent()
          return
        }
        if (disabled) return
        const pageStep = Math.max(1, Math.round((max - min) / 10))
        let next: number | null = null
        switch (event.key) {
          case 'ArrowUp':
            next = value + 1
            break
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
            next = min
            break
          case 'End':
            next = max
            break
          default:
            return
        }
        event.preventDefault()
        const clamped = clampAdjustmentValue(next, min, max)
        if (inputRef.current) inputRef.current.value = String(clamped)
        if (clamped !== value) onChange(clamped)
      }}
    />
  )
}

export function PaletteAdjustments({
  offsets,
  swatches,
  pinnedSwatchIds,
  swatchCount,
  unlockedCount,
  allLocked,
  hasDraft,
  hasChanges,
  onChange,
  onSwatchColorChange,
  onApply,
  onReset,
  onCancel,
  triggerRef,
}: PaletteAdjustmentsProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const mapHeadingId = `${baseId}-map-heading`
  const mapHintId = `${baseId}-map-hint`
  const panelRef = useRef<HTMLElement>(null)
  const [selectedMapId, setSelectedMapId] = useState<string | null>(null)

  const pinnedIds = useMemo(() => new Set(pinnedSwatchIds), [pinnedSwatchIds])
  const mapMarkers = useMemo<ColorMapMarker[]>(
    () =>
      swatches.map((swatch, index) => ({
        id: swatch.id,
        hex: swatch.hex,
        label: index + 1,
        hsv: rgbToHsv(hexToRgb(swatch.hex)),
        locked: swatch.locked,
        pinned: pinnedIds.has(swatch.id),
      })),
    [pinnedIds, swatches],
  )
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
            you apply them. Sliders preview live; typed values apply when you press Enter.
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

        <section className="insights-section adjustments-map" aria-labelledby={mapHeadingId}>
          <div className="insights-section__head">
            <h3 id={mapHeadingId} className="insights-section__title">
              Color map
            </h3>
            <span className="insights-section__meta">HSV</span>
          </div>
          <div className="insights-color-map">
            <ColorMapChart
              markers={mapMarkers}
              label="Palette color map. Drag a numbered dot on the wheel to change hue and saturation, or on the value scale to change brightness."
              editable={!allLocked}
              onChange={onSwatchColorChange}
              describedBy={mapHintId}
              selectedId={selectedMapId}
              onMarkerSelect={setSelectedMapId}
            />
            <p id={mapHintId} className="insights-color-map__note">
              Drag a numbered dot on the wheel to change hue and saturation, or on the value
              scale to change brightness. Arrow keys adjust a focused dot (Shift moves faster).
              Dragged colors stay fixed while sliders move the rest; Reset clears everything.
              Overlapping colors stack at their exact positions; select a legend entry or dot to
              bring one to the front.
              {allLocked ? ' All colors are locked.' : ''}
            </p>
          </div>
          <ColorMapLegend
            markers={mapMarkers}
            label="Palette color map values"
            showStates
            selectedId={selectedMapId}
            onSelect={setSelectedMapId}
          />
        </section>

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
                  <div
                    className={`adjustment-control__value-field${
                      control.key === 'hue' ? ' has-unit' : ''
                    }`}
                  >
                    <AdjustmentValueInput
                      id={outputId}
                      controlKey={control.key}
                      value={value}
                      min={limits.min}
                      max={limits.max}
                      label={control.label}
                      describedBy={hintId}
                      disabled={allLocked}
                      onChange={(next) => onChange({ ...offsets, [control.key]: next })}
                    />
                    {control.key === 'hue' && (
                      <span className="adjustment-control__unit" aria-hidden="true">
                        °
                      </span>
                    )}
                  </div>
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
                  title={control.hint}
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
