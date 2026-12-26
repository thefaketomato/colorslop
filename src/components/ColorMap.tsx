import { useId, useMemo, useRef, useState } from 'react'
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'
import { readableInk, type Hsv } from '../lib/color'
import {
  dragValueHsv,
  dragWheelHsv,
  hsvFromValuePointer,
  hsvFromWheelPointer,
  roundHsv,
  wheelPointerVector,
  type WheelPointerVector,
} from '../lib/colorMap'
import { hsvWheelPoint } from '../lib/insights'
import type { SwatchHsvInsight } from '../lib/insights'

export interface ColorMapMarker {
  id: string
  hex: string
  hsv: Hsv
  /** Number shown inside the dot/legend; omitted for the single-color editor. */
  label?: string | number
  locked?: boolean
  pinned?: boolean
}

interface ColorMapChartProps {
  markers: readonly ColorMapMarker[]
  label: string
  editable?: boolean
  onChange?: (id: string, hsv: Hsv) => void
  /** Allow clicking/dragging the wheel/value surface itself (single-color editor). */
  backgroundDrag?: boolean
  describedBy?: string
}

interface ColorMapProps {
  positions: readonly SwatchHsvInsight[]
}

interface WheelMarker {
  marker: ColorMapMarker
  x: number
  y: number
}

interface ValueMarker {
  marker: ColorMapMarker
  left: number
  top: number
}

type MarkerKind = 'wheel' | 'value'

type DragState =
  | {
      id: string
      kind: 'wheel'
      pointerId: number
      mode: 'delta' | 'absolute'
      startHsv: Hsv
      startVector: WheelPointerVector
    }
  | {
      id: string
      kind: 'value'
      pointerId: number
      mode: 'delta' | 'absolute'
      startHsv: Hsv
      startY: number
    }

type DotStyle = CSSProperties & {
  '--swatch': string
  '--ink': string
}

const WHEEL_MIN_DISTANCE = 9
const VALUE_TOP = 5
const VALUE_BOTTOM = 95
const VALUE_CLUSTER_GAP = 9
const VALUE_COLUMN_STEP = 25
const VALUE_ROW_STEP = 8.5

function dotStyle(marker: ColorMapMarker): DotStyle {
  return { '--swatch': marker.hex, '--ink': readableInk(marker.hex) }
}

function positionedDotStyle(marker: ColorMapMarker, left: number, top: number): DotStyle {
  return { ...dotStyle(marker), left: `${left}%`, top: `${top}%` }
}

function markerTitle(marker: ColorMapMarker): string {
  const prefix = marker.label !== undefined ? `#${marker.label} ${marker.hex}` : marker.hex
  const state = marker.locked ? ' (locked)' : marker.pinned ? ' (edited)' : ''
  return `${prefix} — H ${Math.round(marker.hsv.h)}°, S ${Math.round(marker.hsv.s)}%, V ${Math.round(marker.hsv.v)}%${state}`
}

function markerAriaLabel(marker: ColorMapMarker, kind: MarkerKind): string {
  const name =
    marker.label !== undefined
      ? `Color ${marker.label} ${marker.hex}`
      : `Current color ${marker.hex}`
  if (kind === 'wheel') {
    return `${name} on color wheel — hue ${Math.round(marker.hsv.h)}°, saturation ${Math.round(marker.hsv.s)}%`
  }
  return `${name} on value scale — value ${Math.round(marker.hsv.v)}%`
}

/**
 * Nudges overlapping wheel dots into a small deterministic rosette so colors
 * with identical (or nearly identical) hue/saturation stay individually visible.
 */
function layoutWheelMarkers(markers: readonly ColorMapMarker[]): WheelMarker[] {
  const placed: WheelMarker[] = []
  for (const marker of markers) {
    const base = hsvWheelPoint(marker.hsv.h, marker.hsv.s)
    let chosen = base
    const collides = (x: number, y: number) =>
      placed.some((entry) => Math.hypot(entry.x - x, entry.y - y) < WHEEL_MIN_DISTANCE)

    if (collides(base.x, base.y)) {
      search: for (let ring = 1; ring <= 4; ring += 1) {
        const radius = ring * WHEEL_MIN_DISTANCE * 0.75
        const steps = 6
        for (let step = 0; step < steps; step += 1) {
          const angle = ((step + ring * 0.5) / steps) * Math.PI * 2
          const candidate = {
            x: Math.min(96, Math.max(4, base.x + Math.cos(angle) * radius)),
            y: Math.min(96, Math.max(4, base.y + Math.sin(angle) * radius)),
          }
          if (!collides(candidate.x, candidate.y)) {
            chosen = candidate
            break search
          }
        }
      }
    }

    placed.push({ marker, x: chosen.x, y: chosen.y })
  }
  return placed
}

function valueTopPercent(value: number): number {
  const clamped = Math.min(100, Math.max(0, value))
  return VALUE_BOTTOM - (clamped / 100) * (VALUE_BOTTOM - VALUE_TOP)
}

/**
 * Places value-scale dots at their value height. Nearby values share a
 * horizontally centered lane cluster; larger clusters wrap into extra rows
 * around the same value level so every number stays readable.
 */
function layoutValueMarkers(markers: readonly ColorMapMarker[]): ValueMarker[] {
  const sorted = [...markers].sort((a, b) => a.hsv.v - b.hsv.v || a.id.localeCompare(b.id))
  const clusters: Array<{ anchor: number; entries: ColorMapMarker[] }> = []
  for (const marker of sorted) {
    const current = clusters[clusters.length - 1]
    if (current && marker.hsv.v - current.anchor <= VALUE_CLUSTER_GAP) {
      current.entries.push(marker)
    } else {
      clusters.push({ anchor: marker.hsv.v, entries: [marker] })
    }
  }

  const byId = new Map<string, ValueMarker>()
  for (const cluster of clusters) {
    const entries = cluster.entries
    const count = entries.length
    const rows = count > 4 ? Math.ceil(count / 4) : 1
    const perRow = Math.ceil(count / rows)
    const rowOffsets = (row: number) => (row - (rows - 1) / 2) * VALUE_ROW_STEP
    const raw = entries.map((marker, slot) => {
      // Higher values take upper rows so row wrapping never inverts value order.
      const fromTop = count - 1 - slot
      const row = Math.floor(fromTop / perRow)
      const slotInRow = fromTop % perRow
      const rowCount = Math.min(perRow, count - row * perRow)
      const span = (rowCount - 1) * VALUE_COLUMN_STEP
      const left = 50 - span / 2 + slotInRow * VALUE_COLUMN_STEP
      return {
        marker,
        left,
        top: valueTopPercent(marker.hsv.v) + rowOffsets(row),
      }
    })

    // Keep the whole cluster inside the plot's vertical bounds.
    const minTop = Math.min(...raw.map((entry) => entry.top))
    const maxTop = Math.max(...raw.map((entry) => entry.top))
    let shift = 0
    if (minTop < VALUE_TOP) shift = VALUE_TOP - minTop
    else if (maxTop > VALUE_BOTTOM) shift = VALUE_BOTTOM - maxTop
    for (const entry of raw) {
      byId.set(entry.marker.id, {
        marker: entry.marker,
        left: entry.left,
        top: entry.top + shift,
      })
    }
  }
  return markers.map((marker) => byId.get(marker.id) as ValueMarker)
}

export function ColorMapChart({
  markers,
  label,
  editable = false,
  onChange,
  backgroundDrag = false,
  describedBy,
}: ColorMapChartProps) {
  const wheelRef = useRef<HTMLDivElement>(null)
  const valuePlotRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const [activeDrag, setActiveDrag] = useState<{ id: string; kind: MarkerKind } | null>(null)

  const wheelLayout = useMemo(
    () => new Map(layoutWheelMarkers(markers).map((entry) => [entry.marker.id, entry])),
    [markers],
  )
  const valueLayout = useMemo(
    () => new Map(layoutValueMarkers(markers).map((entry) => [entry.marker.id, entry])),
    [markers],
  )

  const interactive = Boolean(editable && onChange)
  const singleMarker = markers.length === 1 ? markers[0] : null
  const canBackgroundDrag = Boolean(
    interactive && backgroundDrag && singleMarker && !singleMarker.locked,
  )

  const handleMarkerPointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    marker: ColorMapMarker,
    kind: MarkerKind,
  ) => {
    if (!interactive || marker.locked) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      // Pointer capture is an enhancement; dragging still works without it.
    }
    event.currentTarget.focus()
    const rect =
      kind === 'wheel'
        ? wheelRef.current?.getBoundingClientRect()
        : valuePlotRef.current?.getBoundingClientRect()
    if (!rect) return
    dragRef.current =
      kind === 'wheel'
        ? {
            id: marker.id,
            kind,
            pointerId: event.pointerId,
            mode: 'delta',
            startHsv: marker.hsv,
            startVector: wheelPointerVector(event.clientX, event.clientY, rect),
          }
        : {
            id: marker.id,
            kind,
            pointerId: event.pointerId,
            mode: 'delta',
            startHsv: marker.hsv,
            startY: event.clientY,
          }
    setActiveDrag({ id: marker.id, kind })
  }

  const handleDragMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId || !onChange) return
    event.preventDefault()
    if (drag.kind === 'wheel') {
      const rect = wheelRef.current?.getBoundingClientRect()
      if (!rect) return
      const next =
        drag.mode === 'delta'
          ? dragWheelHsv(
              drag.startHsv,
              drag.startVector,
              wheelPointerVector(event.clientX, event.clientY, rect),
            )
          : hsvFromWheelPointer(
              event.clientX,
              event.clientY,
              rect,
              drag.startHsv.v,
              drag.startHsv.h,
            )
      onChange(drag.id, next)
      return
    }
    const rect = valuePlotRef.current?.getBoundingClientRect()
    if (!rect) return
    const next =
      drag.mode === 'delta'
        ? dragValueHsv(drag.startHsv, drag.startY, event.clientY, rect)
        : hsvFromValuePointer(event.clientY, rect, drag.startHsv.h, drag.startHsv.s)
    onChange(drag.id, next)
  }

  const handleDragEnd = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    setActiveDrag(null)
  }

  const handleSurfacePointerDown = (
    kind: MarkerKind,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (!canBackgroundDrag || !singleMarker || !onChange) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('.insights-map-dot--interactive')) return
    event.preventDefault()
    const rect =
      kind === 'wheel'
        ? wheelRef.current?.getBoundingClientRect()
        : valuePlotRef.current?.getBoundingClientRect()
    if (!rect) return
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      // Pointer capture is an enhancement; dragging still works without it.
    }
    dragRef.current =
      kind === 'wheel'
        ? {
            id: singleMarker.id,
            kind,
            pointerId: event.pointerId,
            mode: 'absolute',
            startHsv: singleMarker.hsv,
            startVector: { x: 0, y: 0 },
          }
        : {
            id: singleMarker.id,
            kind,
            pointerId: event.pointerId,
            mode: 'absolute',
            startHsv: singleMarker.hsv,
            startY: event.clientY,
          }
    setActiveDrag({ id: singleMarker.id, kind })
    const next =
      kind === 'wheel'
        ? hsvFromWheelPointer(
            event.clientX,
            event.clientY,
            rect,
            singleMarker.hsv.v,
            singleMarker.hsv.h,
          )
        : hsvFromValuePointer(
            event.clientY,
            rect,
            singleMarker.hsv.h,
            singleMarker.hsv.s,
          )
    onChange(singleMarker.id, next)
  }

  const surfaceHandlers = (kind: MarkerKind) =>
    canBackgroundDrag
      ? {
          onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) =>
            handleSurfacePointerDown(kind, event),
          onPointerMove: handleDragMove,
          onPointerUp: handleDragEnd,
          onPointerCancel: handleDragEnd,
          onLostPointerCapture: handleDragEnd,
        }
      : {}

  const handleMarkerKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    marker: ColorMapMarker,
    kind: MarkerKind,
  ) => {
    if (!interactive || marker.locked || event.defaultPrevented || !onChange) return
    const step = event.shiftKey ? 15 : 5
    if (kind === 'wheel') {
      let next: Hsv | null = null
      switch (event.key) {
        case 'ArrowLeft':
          next = { ...marker.hsv, h: marker.hsv.h - step }
          break
        case 'ArrowRight':
          next = { ...marker.hsv, h: marker.hsv.h + step }
          break
        case 'ArrowUp':
          next = { ...marker.hsv, s: marker.hsv.s + step }
          break
        case 'ArrowDown':
          next = { ...marker.hsv, s: marker.hsv.s - step }
          break
        default:
          return
      }
      event.preventDefault()
      onChange(marker.id, roundHsv(next))
      return
    }
    let nextValue: number | null = null
    switch (event.key) {
      case 'ArrowUp':
      case 'ArrowRight':
        nextValue = marker.hsv.v + step
        break
      case 'ArrowDown':
      case 'ArrowLeft':
        nextValue = marker.hsv.v - step
        break
      case 'Home':
        nextValue = 0
        break
      case 'End':
        nextValue = 100
        break
      default:
        return
    }
    event.preventDefault()
    onChange(marker.id, roundHsv({ ...marker.hsv, v: nextValue }))
  }

  const renderDot = (
    marker: ColorMapMarker,
    kind: MarkerKind,
    left: number,
    top: number,
    active: boolean,
  ) => {
    const baseClass =
      kind === 'wheel'
        ? 'insights-map-dot insights-wheel__dot'
        : 'insights-map-dot insights-value-scale__dot'
    const stateClasses = [
      marker.locked ? 'is-locked' : '',
      marker.pinned && !marker.locked ? 'is-pinned' : '',
      active ? 'is-dragging' : '',
    ]
      .filter(Boolean)
      .join(' ')
    const className = `${baseClass}${stateClasses ? ` ${stateClasses}` : ''}`
    const style = positionedDotStyle(marker, left, top)
    const content = marker.label ?? ''
    const title = markerTitle(marker)

    if (!interactive || marker.locked) {
      return (
        <span key={marker.id} className={className} style={style} title={title} aria-hidden="true">
          {content}
        </span>
      )
    }

    return (
      <button
        key={marker.id}
        type="button"
        className={`${className} insights-map-dot--interactive`}
        style={style}
        title={title}
        aria-label={markerAriaLabel(marker, kind)}
        aria-describedby={describedBy}
        onPointerDown={(event) => handleMarkerPointerDown(event, marker, kind)}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
        onLostPointerCapture={handleDragEnd}
        onKeyDown={(event) => handleMarkerKeyDown(event, marker, kind)}
      >
        {content}
      </button>
    )
  }

  const rootProps = editable
    ? { role: 'group' as const, 'aria-label': label }
    : { role: 'img' as const, 'aria-label': label }

  return (
    <div className="insights-color-map__charts" {...rootProps}>
      <div className="insights-wheel-block">
        <div className="insights-wheel-frame">
          <div
            ref={wheelRef}
            className={`insights-wheel${canBackgroundDrag ? ' is-draggable-surface' : ''}`}
            {...surfaceHandlers('wheel')}
          >
            {markers.map((marker) => {
              const active = activeDrag?.id === marker.id && activeDrag.kind === 'wheel'
              const layout = wheelLayout.get(marker.id)
              const point = active
                ? hsvWheelPoint(marker.hsv.h, marker.hsv.s)
                : layout
                  ? { x: layout.x, y: layout.y }
                  : hsvWheelPoint(marker.hsv.h, marker.hsv.s)
              return renderDot(marker, 'wheel', point.x, point.y, active)
            })}
          </div>
        </div>
        <span className="insights-color-map__axis-label">Hue × saturation</span>
      </div>

      <div className="insights-value-block">
        <div className="insights-value-scale">
          <div className="insights-value-scale__ticks" aria-hidden="true">
            <span>100</span>
            <span>50</span>
            <span>0</span>
          </div>
          <div
            ref={valuePlotRef}
            className={`insights-value-scale__plot${canBackgroundDrag ? ' is-draggable-surface' : ''}`}
            {...surfaceHandlers('value')}
          >
            <span className="insights-value-scale__track" aria-hidden="true" />
            {markers.map((marker) => {
              const active = activeDrag?.id === marker.id && activeDrag.kind === 'value'
              const layout = valueLayout.get(marker.id)
              const left = layout?.left ?? 50
              const top = active ? valueTopPercent(marker.hsv.v) : (layout?.top ?? valueTopPercent(marker.hsv.v))
              return renderDot(marker, 'value', left, top, active)
            })}
          </div>
        </div>
        <span className="insights-color-map__axis-label">Value</span>
      </div>
    </div>
  )
}

interface ColorMapLegendProps {
  markers: readonly ColorMapMarker[]
  label: string
  showStates?: boolean
}

export function ColorMapLegend({ markers, label, showStates = false }: ColorMapLegendProps) {
  return (
    <ul className="insights-hsv-legend" aria-label={label}>
      {markers.map((marker) => (
        <li key={marker.id} className="insights-hsv-legend__item">
          <span
            className={`insights-map-dot insights-map-dot--static${
              marker.locked ? ' is-locked' : ''
            }${marker.pinned && !marker.locked ? ' is-pinned' : ''}`}
            style={dotStyle(marker)}
            aria-hidden="true"
          >
            {marker.label ?? ''}
          </span>
          <span className="insights-hsv-legend__text">
            <span className="insights-hsv-legend__hex">
              {marker.label !== undefined ? (
                <span className="sr-only">Color {marker.label} </span>
              ) : null}
              {marker.hex}
              {showStates && marker.locked ? (
                <span className="insights-hsv-legend__tag">Locked</span>
              ) : null}
              {showStates && marker.pinned && !marker.locked ? (
                <span className="insights-hsv-legend__tag">Edited</span>
              ) : null}
            </span>
            <span className="insights-hsv-legend__values">
              {`H ${Math.round(marker.hsv.h)}° S ${Math.round(marker.hsv.s)}% V ${Math.round(marker.hsv.v)}%`}
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}

export function ColorMap({ positions }: ColorMapProps) {
  const baseId = useId()
  const headingId = `${baseId}-heading`
  const markers = useMemo<ColorMapMarker[]>(
    () =>
      positions.map((position) => ({
        id: `insights-${position.index}`,
        hex: position.hex,
        label: position.index + 1,
        hsv: {
          h: position.hue,
          s: position.saturation,
          v: position.value,
        },
      })),
    [positions],
  )
  const colorWord = positions.length === 1 ? 'color' : 'colors'

  return (
    <section className="insights-section" aria-labelledby={headingId}>
      <div className="insights-section__head">
        <h3 id={headingId} className="insights-section__title">
          Color map
        </h3>
        <span className="insights-section__meta">HSV</span>
      </div>

      <div className="insights-color-map">
        <ColorMapChart
          markers={markers}
          label={`Color wheel and value scale for ${positions.length} ${colorWord}. Hue runs clockwise from red at the top, saturation grows from the center, and value runs from black at 0 to white at 100. Details are listed below.`}
        />
        <p className="insights-color-map__note">
          Hue runs clockwise from red at the top; saturation grows from the center. Value runs
          from black (0) to white (100). Neutrals sit at the center of the wheel.
        </p>
      </div>

      <ColorMapLegend markers={markers} label="HSV positions" />
    </section>
  )
}
