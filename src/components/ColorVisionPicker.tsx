import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ChevronDown, Eye } from 'lucide-react'
import {
  COLOR_VISION_APPROXIMATION_NOTE,
  COLOR_VISION_OPTIONS,
  simulateColorVision,
  type ColorVisionMode,
} from '../lib/colorVision'

interface ColorVisionPickerProps {
  value: ColorVisionMode
  isOpen: boolean
  onToggle: () => void
  onClose: () => void
  onSelect: (mode: ColorVisionMode) => void
  /** Global Space shortcut, used once after a selection when focus returns to the trigger. */
  onSpaceGenerate: () => void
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

export function ColorVisionPicker({
  value,
  isOpen,
  onToggle,
  onClose,
  onSelect,
  onSpaceGenerate,
}: ColorVisionPickerProps) {
  const baseId = useId()
  const headingId = `${baseId}-heading`
  const dialogId = `${baseId}-dialog`
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const generateOnSpaceRef = useRef(false)
  const [focusIndex, setFocusIndex] = useState(() =>
    Math.max(
      0,
      COLOR_VISION_OPTIONS.findIndex((option) => option.id === value),
    ),
  )

  const selected =
    COLOR_VISION_OPTIONS.find((option) => option.id === value) ?? COLOR_VISION_OPTIONS[0]

  // Move focus into the option list when the popover opens. The option's
  // onFocus handler updates the roving tab index for arrow-key navigation.
  useEffect(() => {
    if (!isOpen) return
    const selectedIndex = COLOR_VISION_OPTIONS.findIndex((option) => option.id === value)
    const startIndex = selectedIndex >= 0 ? selectedIndex : 0
    optionRefs.current[startIndex]?.focus()
  }, [isOpen, value])

  // Dismiss on outside pointer, focus leaving the picker, or Escape.
  useEffect(() => {
    if (!isOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        onClose()
      }
    }
    const handleFocusIn = (event: FocusEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        onClose()
      }
    }
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('focusin', handleFocusIn)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('focusin', handleFocusIn)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  const handleSelect = (nextMode: ColorVisionMode) => {
    onSelect(nextMode)
    onClose()
    generateOnSpaceRef.current = true
    triggerRef.current?.focus()
  }

  const handleTriggerClick = () => {
    generateOnSpaceRef.current = false
    onToggle()
  }

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!generateOnSpaceRef.current) return
    if (
      event.code !== 'Space' ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    ) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    generateOnSpaceRef.current = false
    event.currentTarget.blur()
    if (!event.repeat) onSpaceGenerate()
  }

  const handleOptionKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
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

  return (
    <div
      className={`style-picker vision-picker style-picker--vision${value !== 'off' ? ' is-active' : ''}`}
      ref={rootRef}
    >
      <button
        ref={triggerRef}
        type="button"
        className="btn style-picker__trigger vision-picker__trigger"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? dialogId : undefined}
        aria-label={`Color vision: ${selected.label}`}
        title={`Color vision simulation: ${selected.label}`}
        data-active={value !== 'off'}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        onBlur={() => {
          generateOnSpaceRef.current = false
        }}
      >
        <Eye size={17} strokeWidth={2.1} aria-hidden="true" className="style-picker__icon" />
        <span className="style-picker__category" aria-hidden="true">
          Vision
        </span>
        <span className="style-picker__value" aria-hidden="true">
          {selected.shortLabel}
        </span>
        <ChevronDown
          size={14}
          strokeWidth={2.3}
          aria-hidden="true"
          className="style-picker__chevron"
        />
      </button>

      {isOpen && (
        <div
          id={dialogId}
          className="style-picker__popover vision-picker__popover"
          role="dialog"
          aria-labelledby={headingId}
        >
          <div className="style-picker__header">
            <h2 id={headingId} className="style-picker__title">
              Color vision simulation
            </h2>
            <span className="style-picker__subtitle">
              Preview color vision deficiencies. {COLOR_VISION_APPROXIMATION_NOTE}
            </span>
          </div>

          <div className="style-picker__options" role="radiogroup" aria-labelledby={headingId}>
            {COLOR_VISION_OPTIONS.map((option, index) => {
              const isSelected = option.id === value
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
                  className={`style-picker__option${isSelected ? ' is-selected' : ''}`}
                  onClick={() => handleSelect(option.id)}
                  onFocus={() => setFocusIndex(index)}
                  onKeyDown={(event) => handleOptionKeyDown(event, index)}
                >
                  <span className="style-picker__glyph" aria-hidden="true">
                    <VisionGlyph mode={option.id} />
                  </span>
                  <span className="style-picker__text">
                    <span className="style-picker__option-label">{option.label}</span>
                    <span className="style-picker__option-description">
                      {option.description}
                    </span>
                  </span>
                  <span className="style-picker__check" aria-hidden="true" />
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
