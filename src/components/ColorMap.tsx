import { useId, useMemo } from 'react'
import type { CSSProperties } from 'react'
import { readableInk } from '../lib/color'
import { hsvWheelPoint } from '../lib/insights'
import type { SwatchHsvInsight } from '../lib/insights'

interface ColorMapProps {
  positions: readonly SwatchHsvInsight[]
}

interface WheelMarker {
  position: SwatchHsvInsight
  x: number
  y: number
}

interface ValueMarker {
  position: SwatchHsvInsight
  left: number
  top: number
}

type DotStyle = CSSProperties & {
  '--swatch': string
  '--ink': string
}

const WHEEL_MIN_DISTANCE = 9
const VALUE_TOP = 5
const VALUE_BOTTOM = 95
const VALUE_CLUSTER_GAP = 9

function dotStyle(position: SwatchHsvInsight): DotStyle {
  return { '--swatch': position.hex, '--ink': readableInk(position.hex) }
}

function positionedDotStyle(
  position: SwatchHsvInsight,
  left: number,
  top: number,
): DotStyle {
  return { ...dotStyle(position), left: `${left}%`, top: `${top}%` }
}

function dotTitle(position: SwatchHsvInsight): string {
  return `#${position.index + 1} ${position.hex} — H ${Math.round(position.hue)}°, S ${Math.round(position.saturation)}%, V ${Math.round(position.value)}%`
}

/**
 * Nudges overlapping wheel dots into a small deterministic rosette so colors
 * with identical (or nearly identical) hue/saturation stay individually visible.
 */
function layoutWheelMarkers(positions: readonly SwatchHsvInsight[]): WheelMarker[] {
  const placed: WheelMarker[] = []
  for (const position of positions) {
    const base = hsvWheelPoint(position.hue, position.saturation)
    let chosen = base
    const collides = (x: number, y: number) =>
      placed.some((marker) => Math.hypot(marker.x - x, marker.y - y) < WHEEL_MIN_DISTANCE)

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

    placed.push({ position, x: chosen.x, y: chosen.y })
  }
  return placed
}

const VALUE_COLUMN_STEP = 25
const VALUE_ROW_STEP = 8.5

/**
 * Places value-scale dots at their value height. Nearby values share a
 * horizontally centered lane cluster; larger clusters wrap into extra rows
 * around the same value level so every number stays readable.
 */
function layoutValueMarkers(positions: readonly SwatchHsvInsight[]): ValueMarker[] {
  const sorted = [...positions].sort((a, b) => a.value - b.value || a.index - b.index)
  const clusters: Array<{ anchor: number; entries: SwatchHsvInsight[] }> = []
  for (const position of sorted) {
    const current = clusters[clusters.length - 1]
    if (current && position.value - current.anchor <= VALUE_CLUSTER_GAP) {
      current.entries.push(position)
    } else {
      clusters.push({ anchor: position.value, entries: [position] })
    }
  }

  const byIndex = new Map<number, ValueMarker>()
  for (const cluster of clusters) {
    const entries = cluster.entries
    const count = entries.length
    const rows = count > 4 ? Math.ceil(count / 4) : 1
    const perRow = Math.ceil(count / rows)
    const rowOffsets = (row: number) => (row - (rows - 1) / 2) * VALUE_ROW_STEP
    const raw = entries.map((position, slot) => {
      // Higher values take upper rows so row wrapping never inverts value order.
      const fromTop = count - 1 - slot
      const row = Math.floor(fromTop / perRow)
      const slotInRow = fromTop % perRow
      const rowCount = Math.min(perRow, count - row * perRow)
      const span = (rowCount - 1) * VALUE_COLUMN_STEP
      const left = 50 - span / 2 + slotInRow * VALUE_COLUMN_STEP
      const value = Math.min(100, Math.max(0, position.value))
      const baseTop = VALUE_BOTTOM - (value / 100) * (VALUE_BOTTOM - VALUE_TOP)
      return { position, left, top: baseTop + rowOffsets(row) }
    })

    // Keep the whole cluster inside the plot's vertical bounds.
    const minTop = Math.min(...raw.map((marker) => marker.top))
    const maxTop = Math.max(...raw.map((marker) => marker.top))
    let shift = 0
    if (minTop < VALUE_TOP) shift = VALUE_TOP - minTop
    else if (maxTop > VALUE_BOTTOM) shift = VALUE_BOTTOM - maxTop
    for (const marker of raw) {
      byIndex.set(marker.position.index, {
        position: marker.position,
        left: marker.left,
        top: marker.top + shift,
      })
    }
  }
  return positions.map((position) => byIndex.get(position.index) as ValueMarker)
}

export function ColorMap({ positions }: ColorMapProps) {
  const baseId = useId()
  const headingId = `${baseId}-heading`
  const wheelMarkers = useMemo(() => layoutWheelMarkers(positions), [positions])
  const valueMarkers = useMemo(() => layoutValueMarkers(positions), [positions])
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
        <div
          className="insights-color-map__charts"
          role="img"
          aria-label={`Color wheel and value scale for ${positions.length} ${colorWord}. Hue runs clockwise from red at the top, saturation grows from the center, and value runs from black at 0 to white at 100. Details are listed below.`}
        >
          <div className="insights-wheel-block">
            <div className="insights-wheel-frame">
              <div className="insights-wheel">
                {wheelMarkers.map(({ position, x, y }) => (
                  <span
                    key={`${position.index}-${position.hex}`}
                    className="insights-map-dot insights-wheel__dot"
                    style={positionedDotStyle(position, x, y)}
                    title={dotTitle(position)}
                    aria-hidden="true"
                  >
                    {position.index + 1}
                  </span>
                ))}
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
              <div className="insights-value-scale__plot">
                <span className="insights-value-scale__track" aria-hidden="true" />
                {valueMarkers.map(({ position, left, top }) => (
                  <span
                    key={`${position.index}-${position.hex}`}
                    className="insights-map-dot insights-value-scale__dot"
                    style={positionedDotStyle(position, left, top)}
                    title={dotTitle(position)}
                    aria-hidden="true"
                  >
                    {position.index + 1}
                  </span>
                ))}
              </div>
            </div>
            <span className="insights-color-map__axis-label">Value</span>
          </div>
        </div>
        <p className="insights-color-map__note">
          Hue runs clockwise from red at the top; saturation grows from the center. Value runs
          from black (0) to white (100). Neutrals sit at the center of the wheel.
        </p>
      </div>

      <ul className="insights-hsv-legend" aria-label="HSV positions">
        {positions.map((position) => (
          <li key={`${position.index}-${position.hex}`} className="insights-hsv-legend__item">
            <span
              className="insights-map-dot insights-map-dot--static"
              style={dotStyle(position)}
              aria-hidden="true"
            >
              {position.index + 1}
            </span>
            <span className="insights-hsv-legend__text">
              <span className="insights-hsv-legend__hex">
                <span className="sr-only">Color {position.index + 1} </span>
                {position.hex}
              </span>
              <span className="insights-hsv-legend__values">
                H {Math.round(position.hue)}° S {Math.round(position.saturation)}% V{' '}
                {Math.round(position.value)}%
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
