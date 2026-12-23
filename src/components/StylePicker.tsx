import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Check, ChevronDown, Palette, SunMoon } from 'lucide-react'
import { harmonyOffsets, type HarmonyMode, type MoodMode } from '../lib/harmonies'

export type PickerKind = 'harmony' | 'mood'

interface PickerOption<T extends string> {
  id: T
  label: string
  shortLabel: string
  description: string
}

export interface AnchorOption {
  index: number
  hex: string
}

export interface AnchorControlProps {
  options: readonly AnchorOption[]
  /** Explicit selected anchor, or null when Automatic is effective. */
  value: number | null
  /** Raw explicit choice exists but is not currently locked and chromatic. */
  hasIneligibleSelection: boolean
  onSelect: (index: number | null) => void
}

interface StylePickerProps<T extends string> {
  kind: PickerKind
  value: T
  options: readonly PickerOption<T>[]
  isOpen: boolean
  onToggle: () => void
  onClose: () => void
  onSelect: (value: T) => void
  /** Optional harmony-anchor section rendered inside the same popover. */
  anchor?: AnchorControlProps
  /** Global Space shortcut, used once after a selection when focus returns to the trigger. */
  onSpaceGenerate: () => void
}

const MOOD_BARS: Record<MoodMode, readonly string[]> = {
  auto: ['#3B4A6B', '#6C8AE4', '#F4C95D', '#E7ECEF'],
  balanced: ['#1E3A5F', '#3E6FB0', '#9EC5E8', '#E4EDF5'],
  vivid: ['#7C3AED', '#EC4899', '#F97316', '#FACC15'],
  soft: ['#B7CEC5', '#D5E2DC', '#E8DDD0', '#C9C5DD'],
  moody: ['#111827', '#312E81', '#6D3A7D', '#E9D8A6'],
}

const BAR_HEIGHTS = [16, 10, 13, 6]
const BAR_X = [2.25, 7.75, 13.25, 18.75]

function HarmonyGlyph({ value }: { value: HarmonyMode }) {
  if (value === 'monochromatic') {
    return (
      <svg viewBox="0 0 24 24" width="24" height="24" className="picker-glyph" aria-hidden="true">
        <rect x="4" y="10" width="4" height="11" rx="2" fill="hsl(212 55% 34%)" />
        <rect x="10" y="5" width="4" height="16" rx="2" fill="hsl(212 68% 52%)" />
        <rect x="16" y="8" width="4" height="13" rx="2" fill="hsl(212 62% 76%)" />
      </svg>
    )
  }

  const offsets = value === 'auto' ? [0, 90, 180, 270] : harmonyOffsets(value, 5)

  return (
    <svg viewBox="0 0 24 24" width="24" height="24" className="picker-glyph" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="9.25"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.2"
        strokeWidth="1"
      />
      {offsets.map((offset, index) => {
        const angle = ((offset - 90) * Math.PI) / 180
        const cx = 12 + 6.2 * Math.cos(angle)
        const cy = 12 + 6.2 * Math.sin(angle)
        const hue =
          value === 'auto'
            ? [8, 45, 150, 260][index % 4]
            : (210 + offset + 360) % 360
        return (
          <circle
            key={`${offset}-${index}`}
            cx={cx}
            cy={cy}
            r="2.55"
            fill={`hsl(${Math.round(hue)} 72% 57%)`}
          />
        )
      })}
    </svg>
  )
}

function MoodGlyph({ value }: { value: MoodMode }) {
  const colors = MOOD_BARS[value]
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" className="picker-glyph" aria-hidden="true">
      {colors.map((color, index) => (
        <rect
          key={`${color}-${index}`}
          x={BAR_X[index]}
          y={22 - BAR_HEIGHTS[index]}
          width="3"
          height={BAR_HEIGHTS[index]}
          rx="1.5"
          fill={color}
        />
      ))}
    </svg>
  )
}

function OptionGlyph({ kind, value }: { kind: PickerKind; value: string }) {
  if (kind === 'harmony') return <HarmonyGlyph value={value as HarmonyMode} />
  return <MoodGlyph value={value as MoodMode} />
}

export function StylePicker<T extends string>({
  kind,
  value,
  options,
  isOpen,
  onToggle,
  onClose,
  onSelect,
  anchor,
  onSpaceGenerate,
}: StylePickerProps<T>) {
  const baseId = useId()
  const headingId = `${baseId}-heading`
  const anchorHeadingId = `${baseId}-anchor-heading`
  const anchorNoteId = `${baseId}-anchor-note`
  const dialogId = `${baseId}-dialog`
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  // Selection returns focus to the trigger for keyboard users. Without this
  // guard the next Space would natively re-open the picker instead of running
  // the global generate shortcut (the app's pointer-click blur convention
  // normally keeps toolbar buttons out of the way).
  const generateOnSpaceRef = useRef(false)
  const [focusIndex, setFocusIndex] = useState(() =>
    Math.max(
      0,
      options.findIndex((option) => option.id === value),
    ),
  )

  const selected = options.find((option) => option.id === value) ?? options[0]
  const categoryLabel = kind === 'harmony' ? 'Harmony' : 'Mood'
  const heading = kind === 'harmony' ? 'Color harmony' : 'Tone mood'
  const subtitle =
    kind === 'harmony' ? 'How hues relate around the wheel' : 'How light, dark, and muted it feels'
  const Icon = kind === 'harmony' ? Palette : SunMoon

  // Move focus into the option list when the popover opens. The option's
  // onFocus handler updates the roving tab index for arrow-key navigation.
  useEffect(() => {
    if (!isOpen) return
    const selectedIndex = options.findIndex((option) => option.id === value)
    const startIndex = selectedIndex >= 0 ? selectedIndex : 0
    optionRefs.current[startIndex]?.focus()
  }, [isOpen, options, value])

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

  const returnToTrigger = () => {
    onClose()
    generateOnSpaceRef.current = true
    triggerRef.current?.focus()
  }

  const handleSelect = (nextValue: T) => {
    onSelect(nextValue)
    returnToTrigger()
  }

  const handleAnchorSelect = (nextIndex: number | null) => {
    if (!anchor) return
    anchor.onSelect(nextIndex)
    returnToTrigger()
  }

  const anchorNote =
    anchor && anchor.options.length === 0
      ? 'No locked chromatic colors. Auto uses a random hue until you lock one.'
      : anchor && anchor.options.length === 1
        ? `Auto uses ${anchor.options[0].hex}, the only locked chromatic color.`
        : 'Auto uses the first locked chromatic color.'

  const anchorDescription = `${anchor?.hasIneligibleSelection ? 'The saved anchor is no longer locked and chromatic, so Auto is active. ' : ''}${anchorNote}`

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
    const count = options.length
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
    <div className={`style-picker style-picker--${kind}`} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="btn style-picker__trigger"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? dialogId : undefined}
        aria-label={`${categoryLabel}: ${selected.label}`}
        title={`${categoryLabel}: ${selected.label}`}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        onBlur={() => {
          generateOnSpaceRef.current = false
        }}
      >
        <Icon size={16} strokeWidth={2.1} aria-hidden="true" className="style-picker__icon" />
        <span className="style-picker__category" aria-hidden="true">
          {categoryLabel}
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
          className="style-picker__popover"
          role="dialog"
          aria-labelledby={headingId}
        >
          <div className="style-picker__header">
            <span id={headingId} className="style-picker__title">
              {heading}
            </span>
            <span className="style-picker__subtitle">{subtitle}</span>
          </div>

          <div className="style-picker__options" role="radiogroup" aria-labelledby={headingId}>
            {options.map((option, index) => {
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
                  <span className="style-picker__glyph">
                    <OptionGlyph kind={kind} value={option.id} />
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

          {anchor && (
            <div className="style-picker__anchor">
              <div className="style-picker__anchor-header">
                <span id={anchorHeadingId} className="style-picker__anchor-title">
                  Hue anchor
                </span>
                <span className="style-picker__anchor-subtitle">
                  Which locked color sets the scheme
                </span>
              </div>
              <div
                className="style-picker__anchor-options"
                role="radiogroup"
                aria-labelledby={anchorHeadingId}
                aria-describedby={anchorNoteId}
              >
                <label
                  className={`style-picker__anchor-option${anchor.value === null ? ' is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name={`${baseId}-anchor`}
                    checked={anchor.value === null}
                    onChange={() => handleAnchorSelect(null)}
                  />
                  <span className="style-picker__anchor-label">Auto</span>
                </label>
                {anchor.options.map((option) => (
                  <label
                    key={`${option.index}-${option.hex}`}
                    className={`style-picker__anchor-option${anchor.value === option.index ? ' is-selected' : ''}`}
                    title={`Color ${option.index + 1} · ${option.hex}`}
                  >
                    <input
                      type="radio"
                      name={`${baseId}-anchor`}
                      checked={anchor.value === option.index}
                      onChange={() => handleAnchorSelect(option.index)}
                    />
                    <span
                      className="style-picker__anchor-swatch"
                      style={{ backgroundColor: option.hex }}
                      aria-hidden="true"
                    />
                    <span className="style-picker__anchor-label">
                      Color {option.index + 1}{' '}
                      <span className="sr-only">{option.hex}</span>
                    </span>
                  </label>
                ))}
              </div>
              <p id={anchorNoteId} className="style-picker__anchor-note">
                {anchorDescription}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
