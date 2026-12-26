import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FocusEvent as ReactFocusEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, SyntheticEvent } from 'react'
import { Check, Copy, RotateCcw, X } from 'lucide-react'
import { useTransientFlag } from '../hooks/useTransientFlag'
import { copyText } from '../lib/clipboard'
import {
  hexToRgb,
  hsvToHex,
  normalizeHex,
  readableInk,
  rgbToHex,
  rgbToHsv,
  type Hsv,
  type Rgb,
} from '../lib/color'
import { colorNameForHex } from '../lib/colorNames'
import type { Swatch } from '../lib/paletteState'
import {
  RAMP_STEPS,
  buildRamp,
  formatRampText,
  type RampColor,
  type RampStep,
} from '../lib/ramps'
import { ColorMapChart, type ColorMapMarker } from './ColorMap'

interface ColorEditorDialogProps {
  swatch: Swatch
  index: number
  total: number
  showColorNames: boolean
  onApply: (hex: string, step: RampStep | null) => void
  onClose: () => void
}

type ColorModel = 'rgb' | 'hsv'
type RgbChannel = keyof Rgb
type HsvChannel = keyof Hsv

type EditorStyle = CSSProperties & {
  '--editor-color': string
  '--editor-ink': string
}

type RampStyle = CSSProperties & {
  '--ramp-color': string
  '--ramp-ink': string
}

type SliderStyle = CSSProperties & {
  '--slider-track': string
}

const HUE_TRACK =
  'linear-gradient(90deg, #FF0000, #FFFF00, #00FF00, #00FFFF, #0000FF, #FF00FF, #FF0000)'

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function wrapHue(value: number): number {
  return ((Math.round(value) % 360) + 360) % 360
}

/** Rounded HSV values for display, keeping hue/saturation across neutrals. */
function toDisplayHsv(hex: string, previous?: Hsv): Hsv {
  const raw = rgbToHsv(hexToRgb(hex))
  const h = Math.round(raw.h) % 360
  const s = Math.round(raw.s)
  const v = Math.round(raw.v)
  if (previous) {
    if (v === 0) return { h: previous.h, s: previous.s, v: 0 }
    if (s === 0) return { h: previous.h, s: 0, v }
  }
  return { h, s, v }
}

function rgbTrack(rgb: Rgb, channel: RgbChannel): string {
  const start = rgbToHex({ ...rgb, [channel]: 0 })
  const end = rgbToHex({ ...rgb, [channel]: 255 })
  return `linear-gradient(90deg, ${start}, ${end})`
}

interface RampStepCardProps {
  entry: RampColor
  isSelected: boolean
  onSelect: (entry: RampColor) => void
  onCopy: (entry: RampColor) => Promise<boolean>
}

function RampStepCard({ entry, isSelected, onSelect, onCopy }: RampStepCardProps) {
  const [copied, flashCopied] = useTransientFlag(1400)
  const style: RampStyle = {
    '--ramp-color': entry.hex,
    '--ramp-ink': entry.ink,
  }

  const handleCopy = async () => {
    const ok = await onCopy(entry)
    if (ok) flashCopied()
  }

  return (
    <li className={`ramp-step${isSelected ? ' is-selected' : ''}`} style={style}>
      <button
        type="button"
        className="ramp-step__select"
        onClick={() => onSelect(entry)}
        aria-pressed={isSelected}
        aria-label={`Select step ${entry.step} color ${entry.hex}`}
        title={`Use ${entry.hex}`}
      >
        <span className="ramp-step__top">
          <span className="ramp-step__step">{entry.step}</span>
          {isSelected ? (
            <Check size={13} strokeWidth={2.8} aria-hidden="true" />
          ) : null}
        </span>
        <span className="ramp-step__hex">{entry.hex}</span>
      </button>
      <button
        type="button"
        className={`ramp-step__copy${copied ? ' is-copied' : ''}`}
        onClick={handleCopy}
        aria-label={`Copy step ${entry.step} color ${entry.hex}`}
        title={`Copy ${entry.hex}`}
      >
        {copied ? (
          <Check size={12} strokeWidth={2.8} aria-hidden="true" />
        ) : (
          <Copy size={12} strokeWidth={2.3} aria-hidden="true" />
        )}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </li>
  )
}

interface ChannelValueInputProps {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}

function ChannelValueInput({ label, value, min, max, onChange }: ChannelValueInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [invalid, setInvalid] = useState(false)

  // Keep the uncontrolled field synced when sliders, tabs, hex, or ramp
  // selection change the color, without overwriting active typing.
  useEffect(() => {
    const input = inputRef.current
    if (!input || document.activeElement === input) return
    const next = String(value)
    if (input.value !== next) input.value = next
  }, [value])

  const applyValue = (nextValue: number) => {
    const next = clamp(Math.round(nextValue), min, max)
    if (inputRef.current) inputRef.current.value = String(next)
    setInvalid(false)
    if (next !== value) onChange(next)
  }

  const commitClamped = () => {
    const input = inputRef.current
    if (!input) return
    const raw = input.value.trim()
    const parsed = raw === '' ? Number.NaN : Number(raw)
    if (!Number.isFinite(parsed)) {
      input.value = String(value)
      setInvalid(false)
      return
    }
    applyValue(parsed)
  }

  return (
    <input
      ref={inputRef}
      className="color-editor-channel__input"
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={1}
      defaultValue={value}
      aria-label={`${label} value`}
      aria-invalid={invalid ? true : undefined}
      autoComplete="off"
      onBlur={commitClamped}
      onChange={(event) => {
        const raw = event.currentTarget.value.trim()
        const parsed = raw === '' ? Number.NaN : Number(raw)
        if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < min || parsed > max) {
          setInvalid(true)
          return
        }
        setInvalid(false)
        if (parsed !== value) onChange(parsed)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commitClamped()
          return
        }
        const step = event.shiftKey ? 10 : 1
        const pageStep = Math.max(1, Math.round((max - min) / 10))
        let next: number | null = null
        switch (event.key) {
          case 'ArrowUp':
            next = value + step
            break
          case 'ArrowDown':
            next = value - step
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
        applyValue(next)
      }}
    />
  )
}

interface ChannelRowConfig {
  key: string
  label: string
  value: number
  min: number
  max: number
  unit?: string
  valueText: string
  track: string
  onChange: (value: number) => void
}

interface ColorChannelRowProps {
  id: string
  config: ChannelRowConfig
}

function ColorChannelRow({ id, config }: ColorChannelRowProps) {
  return (
    <div className="color-editor-channel">
      <label htmlFor={id} className="color-editor-channel__label">
        {config.label}
      </label>
      <input
        id={id}
        type="range"
        className="color-editor-channel__slider"
        min={config.min}
        max={config.max}
        step={1}
        value={config.value}
        style={{ '--slider-track': config.track } as SliderStyle}
        aria-valuetext={config.valueText}
        onChange={(event) => config.onChange(Number(event.currentTarget.value))}
      />
      <div className="color-editor-channel__value-field">
        <ChannelValueInput
          label={config.label}
          value={config.value}
          min={config.min}
          max={config.max}
          onChange={config.onChange}
        />
        {config.unit ? (
          <span className="color-editor-channel__unit" aria-hidden="true">
            {config.unit}
          </span>
        ) : null}
      </div>
    </div>
  )
}

/**
 * Modal color editor for one swatch: a 50–900 OKLCH shade/tint ramp anchored
 * to the original swatch color, plus direct hex, RGB, and HSV editing. Edits
 * stay in local draft state until Apply; closing never mutates the palette.
 */
export function ColorEditorDialog({
  swatch,
  index,
  total,
  showColorNames,
  onApply,
  onClose,
}: ColorEditorDialogProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const descriptionId = `${baseId}-description`
  const hexId = `${baseId}-hex`
  const hexErrorId = `${baseId}-hex-error`
  const mapHeadingId = `${baseId}-map-heading`
  const mapHintId = `${baseId}-map-hint`
  const panelId = `${baseId}-panel`
  const rgbTabId = `${baseId}-tab-rgb`
  const hsvTabId = `${baseId}-tab-hsv`
  const dialogRef = useRef<HTMLDialogElement>(null)
  const hexInputRef = useRef<HTMLInputElement>(null)
  const rgbTabRef = useRef<HTMLButtonElement>(null)
  const hsvTabRef = useRef<HTMLButtonElement>(null)
  const [draftHex, setDraftHex] = useState(swatch.hex)
  const [hsv, setHsv] = useState<Hsv>(() => toDisplayHsv(swatch.hex))
  const [mode, setMode] = useState<ColorModel>('rgb')
  const [hexError, setHexError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [rampCopied, flashRampCopied] = useTransientFlag(1600)

  const ramp = useMemo(() => buildRamp(swatch.hex), [swatch.hex])
  const initialHsv = useMemo(() => toDisplayHsv(swatch.hex), [swatch.hex])
  const draftName = useMemo(
    () => (showColorNames ? colorNameForHex(draftHex) : null),
    [draftHex, showColorNames],
  )
  const rgb = useMemo(() => hexToRgb(draftHex), [draftHex])
  const previewStyle: EditorStyle = {
    '--editor-color': draftHex,
    '--editor-ink': readableInk(draftHex),
  }
  const isDirty =
    draftHex !== swatch.hex ||
    hsv.h !== initialHsv.h ||
    hsv.s !== initialHsv.s ||
    hsv.v !== initialHsv.v

  // Open the native modal dialog and keep dropped files from navigating away
  // while window-wide image import is suspended.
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
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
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

  // Keep the hex input in sync with edits from the ramp, sliders, or Reset
  // unless the user is actively typing in it.
  useEffect(() => {
    const input = hexInputRef.current
    if (!input || document.activeElement === input) return
    if (input.value !== draftHex) input.value = draftHex
  }, [draftHex])

  const closeDialog = useCallback(() => {
    const dialog = dialogRef.current
    if (dialog && typeof dialog.close === 'function' && dialog.open) {
      dialog.close()
    }
    onClose()
  }, [onClose])

  const handleDialogCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault()
    closeDialog()
  }

  const handleDialogClick = (event: ReactMouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) closeDialog()
  }

  const applyHex = useCallback((rawHex: string): boolean => {
    const normalized = normalizeHex(rawHex)
    if (!normalized) return false
    setDraftHex(normalized)
    setHsv((previous) => toDisplayHsv(normalized, previous))
    setHexError(null)
    return true
  }, [])

  const handleRgbChange = (channel: RgbChannel, value: number) => {
    const nextRgb: Rgb = {
      ...rgb,
      [channel]: clamp(Math.round(value), 0, 255),
    }
    const nextHex = rgbToHex(nextRgb)
    setDraftHex(nextHex)
    setHsv((previous) => toDisplayHsv(nextHex, previous))
    setHexError(null)
  }

  const applyHsv = useCallback((next: Hsv) => {
    setHsv(next)
    setDraftHex(hsvToHex(next.h, next.s, next.v))
    setHexError(null)
  }, [])

  const handleMapChange = useCallback(
    (_id: string, next: Hsv) => {
      applyHsv(next)
    },
    [applyHsv],
  )

  const mapMarkers = useMemo<ColorMapMarker[]>(
    () => [{ id: 'draft', hex: draftHex, hsv }],
    [draftHex, hsv],
  )

  const handleHsvChange = (channel: HsvChannel, value: number) => {
    applyHsv({
      ...hsv,
      [channel]: channel === 'h' ? wrapHue(value) : clamp(Math.round(value), 0, 100),
    })
  }

  const handleSelectRamp = useCallback(
    (entry: RampColor) => {
      applyHex(entry.hex)
    },
    [applyHex],
  )

  const handleReset = () => {
    setDraftHex(swatch.hex)
    setHsv(initialHsv)
    setHexError(null)
    if (hexInputRef.current) hexInputRef.current.value = swatch.hex
  }

  const handleTabKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    current: ColorModel,
  ) => {
    let next: ColorModel | null = null
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = current === 'rgb' ? 'hsv' : 'rgb'
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = current === 'rgb' ? 'hsv' : 'rgb'
    } else if (event.key === 'Home') {
      next = 'rgb'
    } else if (event.key === 'End') {
      next = 'hsv'
    }
    if (!next) return
    event.preventDefault()
    setMode(next)
    ;(next === 'rgb' ? rgbTabRef : hsvTabRef).current?.focus()
  }

  const handleCopyStep = useCallback(async (entry: RampColor): Promise<boolean> => {
    const ok = await copyText(entry.hex)
    setAnnouncement(
      ok ? `Copied ${entry.hex} (step ${entry.step})` : `Couldn't copy ${entry.hex}`,
    )
    return ok
  }, [])

  const handleCopyRamp = async () => {
    const ok = await copyText(formatRampText(ramp))
    if (ok) {
      flashRampCopied()
      setAnnouncement(`Copied ${RAMP_STEPS.length}-step ramp`)
    } else {
      setAnnouncement("Couldn't copy ramp")
    }
  }

  const handleHexKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    const input = event.currentTarget
    const normalized = normalizeHex(input.value)
    if (!normalized) {
      setHexError('Invalid hex')
      return
    }
    input.value = normalized
    applyHex(normalized)
  }

  const handleHexBlur = (event: ReactFocusEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const normalized = normalizeHex(input.value)
    if (normalized) {
      input.value = normalized
      if (normalized !== draftHex) applyHex(normalized)
    } else {
      input.value = draftHex
    }
    setHexError(null)
  }

  const handleApply = () => {
    if (draftHex === swatch.hex) return
    const step = ramp.find((entry) => entry.hex === draftHex)?.step ?? null
    onApply(draftHex, step)
  }

  const rgbRows: ChannelRowConfig[] = [
    {
      key: 'r',
      label: 'Red',
      value: rgb.r,
      min: 0,
      max: 255,
      valueText: String(rgb.r),
      track: rgbTrack(rgb, 'r'),
      onChange: (value) => handleRgbChange('r', value),
    },
    {
      key: 'g',
      label: 'Green',
      value: rgb.g,
      min: 0,
      max: 255,
      valueText: String(rgb.g),
      track: rgbTrack(rgb, 'g'),
      onChange: (value) => handleRgbChange('g', value),
    },
    {
      key: 'b',
      label: 'Blue',
      value: rgb.b,
      min: 0,
      max: 255,
      valueText: String(rgb.b),
      track: rgbTrack(rgb, 'b'),
      onChange: (value) => handleRgbChange('b', value),
    },
  ]

  const hsvRows: ChannelRowConfig[] = [
    {
      key: 'h',
      label: 'Hue',
      value: hsv.h,
      min: 0,
      max: 359,
      unit: '°',
      valueText: `${hsv.h} degrees`,
      track: HUE_TRACK,
      onChange: (value) => handleHsvChange('h', value),
    },
    {
      key: 's',
      label: 'Saturation',
      value: hsv.s,
      min: 0,
      max: 100,
      unit: '%',
      valueText: `${hsv.s} percent`,
      track: `linear-gradient(90deg, ${hsvToHex(hsv.h, 0, hsv.v)}, ${hsvToHex(hsv.h, 100, hsv.v)})`,
      onChange: (value) => handleHsvChange('s', value),
    },
    {
      key: 'v',
      label: 'Value',
      value: hsv.v,
      min: 0,
      max: 100,
      unit: '%',
      valueText: `${hsv.v} percent`,
      track: `linear-gradient(90deg, #000000, ${hsvToHex(hsv.h, hsv.s, 100)})`,
      onChange: (value) => handleHsvChange('v', value),
    },
  ]

  const channelRows = mode === 'rgb' ? rgbRows : hsvRows

  return (
    <dialog
      ref={dialogRef}
      className="color-editor-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={handleDialogCancel}
      onClick={handleDialogClick}
    >
      <div className="color-editor-dialog__panel">
        <header className="color-editor-dialog__header">
          <div className="color-editor-dialog__heading">
            <span
              className="color-editor-dialog__source-chip"
              style={previewStyle}
              aria-hidden="true"
            >
              Aa
            </span>
            <div className="color-editor-dialog__heading-text">
              <h2 id={titleId} className="color-editor-dialog__title">
                Edit color
              </h2>
              <p id={descriptionId} className="color-editor-dialog__subtitle">
                {`Color ${index + 1} of ${total} · Original ${swatch.hex}${
                  swatch.locked ? ' · Locked' : ''
                }`}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="color-editor-dialog__close"
            onClick={closeDialog}
            aria-label="Close color editor"
            title="Close"
          >
            <X size={18} strokeWidth={2.3} aria-hidden="true" />
          </button>
        </header>

        <div className="color-editor-dialog__body">
          <p className="color-editor-dialog__note">
            Tints lighten toward 50 and shades darken toward 900 in OKLCH from the
            original color. Select a step or edit RGB/HSV values, then apply —
            applying is undoable
            {swatch.locked ? ' and keeps it locked' : ''}.
          </p>

          <div className="color-editor-preview" style={previewStyle}>
            <span className="color-editor-preview__swatch" aria-hidden="true">
              <span className="color-editor-preview__aa">Aa</span>
              {showColorNames && draftName ? (
                <span className="color-editor-preview__name" title={draftName}>
                  {draftName}
                </span>
              ) : null}
              <span className="color-editor-preview__hex">{draftHex}</span>
            </span>
            <div className="color-editor-hex">
              <label htmlFor={hexId} className="color-editor-hex__label">
                Hex
              </label>
              <input
                ref={hexInputRef}
                id={hexId}
                className="color-editor-hex__input"
                type="text"
                defaultValue={draftHex}
                aria-invalid={hexError ? true : undefined}
                aria-describedby={hexError ? hexErrorId : undefined}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={12}
                onChange={(event) => {
                  const normalized = normalizeHex(event.currentTarget.value)
                  if (normalized) {
                    if (normalized !== draftHex) applyHex(normalized)
                    setHexError(null)
                  }
                }}
                onKeyDown={handleHexKeyDown}
                onBlur={handleHexBlur}
              />
              {hexError ? (
                <span id={hexErrorId} className="color-editor-hex__error" role="alert">
                  {hexError}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              className="color-editor-reset"
              onClick={handleReset}
              disabled={!isDirty}
              title="Reset to the original color"
            >
              <RotateCcw size={13} strokeWidth={2.4} aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>

          <section className="color-editor-section color-editor-map" aria-labelledby={mapHeadingId}>
            <div className="color-editor-section__header">
              <h3 id={mapHeadingId} className="color-editor-section__title">
                Color map
              </h3>
              <span className="color-editor-section__meta">HSV · Drag to edit</span>
            </div>
            <div className="insights-color-map color-editor-color-map">
              <ColorMapChart
                markers={mapMarkers}
                editable
                backgroundDrag
                onChange={handleMapChange}
                label="Color map for the current draft color. Drag the dot on the wheel to change hue and saturation, or on the value scale to change brightness."
                describedBy={mapHintId}
              />
              <div className="color-editor-color-map__side">
                <dl className="color-editor-color-map__values" aria-label="Current HSV values">
                  <div>
                    <dt>H</dt>
                    <dd>{hsv.h}°</dd>
                  </div>
                  <div>
                    <dt>S</dt>
                    <dd>{hsv.s}%</dd>
                  </div>
                  <div>
                    <dt>V</dt>
                    <dd>{hsv.v}%</dd>
                  </div>
                </dl>
                <p id={mapHintId} className="insights-color-map__note">
                  Drag the dot around the wheel for hue and saturation, or up and down on the
                  value scale. Arrow keys adjust the focused dot (Shift moves faster).
                </p>
              </div>
            </div>
          </section>

          <div className="color-editor-layout">
            <section className="color-editor-section color-editor-section--ramp">
              <div className="color-editor-section__header">
                <h3 className="color-editor-section__title">Shades &amp; tints</h3>
                <span className="color-editor-section__meta">
                  Original {swatch.hex} · 50–900 OKLCH
                </span>
              </div>
              <ol className="ramp-grid" aria-label="Shade and tint ramp steps">
                {ramp.map((entry) => (
                  <RampStepCard
                    key={entry.step}
                    entry={entry}
                    isSelected={entry.hex === draftHex}
                    onSelect={handleSelectRamp}
                    onCopy={handleCopyStep}
                  />
                ))}
              </ol>
            </section>

            <section className="color-editor-section color-editor-section--channels">
              <div className="color-editor-section__header">
                <h3 className="color-editor-section__title">Color values</h3>
                <div className="color-editor-tabs" role="tablist" aria-label="Color model">
                  <button
                    ref={rgbTabRef}
                    id={rgbTabId}
                    type="button"
                    role="tab"
                    className={`color-editor-tab${mode === 'rgb' ? ' is-active' : ''}`}
                    aria-selected={mode === 'rgb'}
                    aria-controls={panelId}
                    tabIndex={mode === 'rgb' ? 0 : -1}
                    onClick={() => setMode('rgb')}
                    onKeyDown={(event) => handleTabKeyDown(event, 'rgb')}
                  >
                    RGB
                  </button>
                  <button
                    ref={hsvTabRef}
                    id={hsvTabId}
                    type="button"
                    role="tab"
                    className={`color-editor-tab${mode === 'hsv' ? ' is-active' : ''}`}
                    aria-selected={mode === 'hsv'}
                    aria-controls={panelId}
                    tabIndex={mode === 'hsv' ? 0 : -1}
                    onClick={() => setMode('hsv')}
                    onKeyDown={(event) => handleTabKeyDown(event, 'hsv')}
                  >
                    HSV
                  </button>
                </div>
              </div>
              <div
                id={panelId}
                role="tabpanel"
                aria-labelledby={mode === 'rgb' ? rgbTabId : hsvTabId}
                className="color-editor-channels"
              >
                {channelRows.map((row) => (
                  <ColorChannelRow
                    key={`${mode}-${row.key}`}
                    id={`${baseId}-channel-${mode}-${row.key}`}
                    config={row}
                  />
                ))}
              </div>
            </section>
          </div>
        </div>

        <footer className="color-editor-dialog__footer">
          <span
            className="sr-only"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {announcement}
          </span>
          <button
            type="button"
            className={`color-editor-button color-editor-button--ghost${rampCopied ? ' is-copied' : ''}`}
            onClick={handleCopyRamp}
          >
            {rampCopied ? (
              <Check size={15} strokeWidth={2.6} aria-hidden="true" />
            ) : (
              <Copy size={14} strokeWidth={2.3} aria-hidden="true" />
            )}
            <span>{rampCopied ? 'Ramp copied' : 'Copy full ramp'}</span>
          </button>
          <div className="color-editor-dialog__actions">
            <button
              type="button"
              className="color-editor-button color-editor-button--ghost"
              onClick={closeDialog}
            >
              Cancel
            </button>
            <button
              type="button"
              className="color-editor-button color-editor-button--primary"
              onClick={handleApply}
              disabled={draftHex === swatch.hex}
              title={
                draftHex === swatch.hex
                  ? 'Choose a different color first'
                  : `Apply ${draftHex} to color ${index + 1}`
              }
            >
              Apply color
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
