import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { Check, EyeOff, Info, X } from 'lucide-react'
import {
  COLOR_VISION_APPROXIMATION_NOTE,
  COLOR_VISION_OPTIONS,
  colorVisionLabel,
  simulateColorVision,
  type ColorVisionMode,
} from '../lib/colorVision'

/** DOM id shared with the toolbar trigger's aria-controls. */
export const COLOR_VISION_SIDEBAR_ID = 'palette-color-vision-sidebar'

interface ColorVisionPanelProps {
  mode: ColorVisionMode
  canApply: boolean
  allLocked: boolean
  onSelect: (mode: ColorVisionMode) => void
  onApply: () => boolean
  onClose: () => void
  triggerRef: RefObject<HTMLButtonElement | null>
}

const GLYPH_SAMPLES = ['#E5484D', '#30A46C', '#0090FF'] as const

function VisionGlyph({ mode }: { mode: ColorVisionMode }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" className="picker-glyph" aria-hidden="true">
      {GLYPH_SAMPLES.map((sample, index) => (
        <circle
          key={sample}
          cx={5 + index * 7}
          cy={12}
          r="2.8"
          fill={simulateColorVision(sample, mode)}
        />
      ))}
    </svg>
  )
}

export function ColorVisionPanel({
  mode,
  canApply,
  allLocked,
  onSelect,
  onApply,
  onClose,
  triggerRef,
}: ColorVisionPanelProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const panelRef = useRef<HTMLElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [focusIndex, setFocusIndex] = useState(() =>
    Math.max(
      0,
      COLOR_VISION_OPTIONS.findIndex((option) => option.id === mode),
    ),
  )

  // Focus the scrollable sidebar when it opens; palette shortcuts still work
  // while focus is on this non-editable container.
  useEffect(() => {
    panelRef.current?.focus()
  }, [])

  const handleClose = useCallback(() => {
    onClose()
    triggerRef.current?.focus()
  }, [onClose, triggerRef])

  const handleApply = useCallback(() => {
    if (!onApply()) return
    // Applying switches the simulation to Off and disables this button; keep
    // keyboard focus inside the panel on the selected Off radio.
    setFocusIndex(0)
    optionRefs.current[0]?.focus()
  }, [onApply])

  // Escape closes the docked sidebar when focus is inside it, on the trigger,
  // or on the page itself. Pickers keep their own Escape.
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

  const handleOptionKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const count = COLOR_VISION_OPTIONS.length
    let nextIndex: number | null = null

    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        nextIndex = (index + 1) % count
        break
      case 'ArrowUp':
      case 'ArrowLeft':
        nextIndex = (index - 1 + count) % count
        break
      case 'Home':
        nextIndex = 0
        break
      case 'End':
        nextIndex = count - 1
        break
      default:
        return
    }

    event.preventDefault()
    setFocusIndex(nextIndex)
    optionRefs.current[nextIndex]?.focus()
  }

  const statusLabel =
    mode === 'off'
      ? 'Off — original palette colors'
      : `Simulating ${colorVisionLabel(mode).toLowerCase()}`
  const applyDisabled = mode === 'off' || allLocked || !canApply
  const applyDisabledReason =
    mode === 'off'
      ? 'Choose a simulation mode to apply'
      : allLocked
        ? 'All colors are locked'
        : !canApply
          ? 'No colors would change'
          : 'Apply simulated colors to unlocked swatches'
  const footerStatus =
    mode !== 'off' && allLocked
      ? 'All colors are locked'
      : mode !== 'off' && !canApply
        ? 'No colors would change'
        : statusLabel

  return (
    <aside
      id={COLOR_VISION_SIDEBAR_ID}
      ref={panelRef}
      className="insights-sidebar vision-sidebar"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="insights-panel__header">
        <div className="insights-panel__heading">
          <h2 id={titleId} className="insights-panel__title">
            Color vision simulation
          </h2>
          <p className="insights-panel__subtitle">
            Preview how the palette appears with color vision deficiencies
          </p>
        </div>
        <button
          type="button"
          className="insights-panel__close"
          onClick={handleClose}
          aria-label="Close color vision simulation"
        >
          <X size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </header>

      <div className="insights-panel__body vision-panel__body">
        <div
          className="style-picker__options vision-panel__options"
          role="radiogroup"
          aria-labelledby={titleId}
        >
          {COLOR_VISION_OPTIONS.map((option, index) => {
            const isSelected = option.id === mode
            return (
              <button
                key={option.id}
                ref={(node) => {
                  optionRefs.current[index] = node
                }}
                type="button"
                role="radio"
                aria-checked={isSelected}
                tabIndex={index === focusIndex ? 0 : -1}
                className={`style-picker__option vision-option${isSelected ? ' is-selected' : ''}`}
                onClick={() => onSelect(option.id)}
                onFocus={() => setFocusIndex(index)}
                onKeyDown={(event) => handleOptionKeyDown(event, index)}
              >
                <span className="style-picker__glyph" aria-hidden="true">
                  <VisionGlyph mode={option.id} />
                </span>
                <span className="style-picker__text">
                  <span className="style-picker__option-label">{option.label}</span>
                  <span className="style-picker__option-description">{option.description}</span>
                </span>
                <span className="style-picker__check" aria-hidden="true">
                  {isSelected && <Check size={15} strokeWidth={2.7} />}
                </span>
              </button>
            )
          })}
        </div>

        <div className="vision-panel__notes">
          <p className="vision-panel__approx">
            <Info size={15} strokeWidth={2.2} aria-hidden="true" />
            <span>{COLOR_VISION_APPROXIMATION_NOTE}</span>
          </p>
          <p className="vision-panel__note">
            Simulation is a preview. Swatch backgrounds and adaptive ink update live, and each
            swatch shows its original value alongside the active effect name (for example
            Protanopia or Achromatopsia). Editing, copying originals, locks, undo, URLs, storage,
            and insights keep the original colors. Applying commits the simulated colors for
            unlocked swatches as one undo/history step and returns simulation to Off; locked
            swatches stay unchanged. Reloading resets simulation to Off.
          </p>
        </div>
      </div>

      <footer className="insights-panel__footer vision-panel__footer">
        <span className="insights-panel__footnote">{footerStatus}</span>
        <div className="vision-panel__actions">
          <button
            type="button"
            className="vision-panel__apply-button"
            onClick={handleApply}
            disabled={applyDisabled}
            title={applyDisabledReason}
          >
            <Check size={14} strokeWidth={2.5} aria-hidden="true" />
            <span>Apply filter to palette</span>
          </button>
          <button
            type="button"
            className="vision-panel__exit-button"
            onClick={() => onSelect('off')}
            disabled={mode === 'off'}
          >
            <EyeOff size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>Exit simulation</span>
          </button>
        </div>
      </footer>
    </aside>
  )
}
