import { describe, expect, it } from 'vitest'
import { normalizeHex } from './color'
import {
  ADJUSTMENT_LIMITS,
  TEMPERATURE_CHROMA_BOOST,
  TEMPERATURE_TARGETS,
  ZERO_ADJUSTMENTS,
  adjustColor,
  adjustPalette,
  adjustSwatches,
  hasAdjustmentOffsets,
  hasAdjustmentOverrides,
  resolveAdjustedSwatches,
  type AdjustmentOffsets,
} from './adjustments'
import { hexToOklch, hueDistance } from './oklch'

const SAMPLE_COLORS = ['#FF5733', '#33FF57', '#3357FF', '#FFD166', '#7B2CBF', '#B08080', '#808080']
const HUE_SAMPLES = ['#FF5733', '#EAB308', '#22C55E', '#3B82F6', '#A855F7']

function withOffsets(patch: Partial<AdjustmentOffsets>): AdjustmentOffsets {
  return { ...ZERO_ADJUSTMENTS, ...patch }
}

function channelValues(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

describe('adjustColor identity', () => {
  it('is an exact normalized identity at zero offsets', () => {
    for (const hex of SAMPLE_COLORS) {
      expect(adjustColor(hex, ZERO_ADJUSTMENTS)).toBe(normalizeHex(hex))
    }
    expect(adjustColor('ff5733', ZERO_ADJUSTMENTS)).toBe('#FF5733')
    expect(hasAdjustmentOffsets(ZERO_ADJUSTMENTS)).toBe(false)
    expect(hasAdjustmentOffsets(withOffsets({ hue: 1 }))).toBe(true)
  })

  it('throws on invalid hex colors', () => {
    expect(() => adjustColor('nope', withOffsets({ hue: 20 }))).toThrow('Invalid hex color')
  })
})

describe('adjustColor hue', () => {
  it('rotates hues and wraps around the wheel so ±180 match', () => {
    const red = '#FF5733'
    const baseHue = hexToOklch(red).h
    const plus = hexToOklch(adjustColor(red, withOffsets({ hue: 90 }))).h
    const minus = hexToOklch(adjustColor(red, withOffsets({ hue: -90 }))).h
    expect(hueDistance(plus, baseHue + 90)).toBeLessThan(2)
    expect(hueDistance(minus, baseHue - 90)).toBeLessThan(2)
    expect(adjustColor(red, withOffsets({ hue: 180 }))).toBe(
      adjustColor(red, withOffsets({ hue: -180 })),
    )
    // Full rotations are identity; ±180 both land opposite the original hue.
    expect(hueDistance(hexToOklch(adjustColor(red, withOffsets({ hue: 180 }))).h, baseHue)).toBeGreaterThan(
      175,
    )
    expect(adjustColor(red, withOffsets({ hue: 0 }))).toBe(red)
    expect(ADJUSTMENT_LIMITS.hue).toEqual({ min: -180, max: 180 })
  })
})

describe('adjustColor saturation', () => {
  it('removes chroma at -100 and neutralizes colors to equal channels', () => {
    for (const hex of ['#FF5733', '#33FF57', '#3357FF', '#7B2CBF']) {
      const adjusted = adjustColor(hex, withOffsets({ saturation: -100 }))
      expect(adjusted).toMatch(/^#[0-9A-F]{6}$/)
      const [r, g, b] = channelValues(adjusted)
      expect(r).toBe(g)
      expect(g).toBe(b)
      expect(hexToOklch(adjusted).c).toBeLessThan(1e-4)
    }
    expect(hexToOklch(adjustColor('#808080', withOffsets({ saturation: 100 }))).c).toBeLessThan(1e-4)
  })

  it('scales relative chroma for positive and intermediate values', () => {
    const muted = '#B08080'
    const base = hexToOklch(muted).c
    const brighterChroma = hexToOklch(adjustColor(muted, withOffsets({ saturation: 50 }))).c
    const mutedChroma = hexToOklch(adjustColor(muted, withOffsets({ saturation: -50 }))).c
    expect(brighterChroma).toBeGreaterThan(base)
    expect(mutedChroma).toBeCloseTo(base * 0.5, 2)
  })
})

describe('adjustColor brightness', () => {
  it('clamps to black at -100 and white at +100 and darkens/lightens in between', () => {
    expect(adjustColor('#FF5733', withOffsets({ brightness: -100 }))).toBe('#000000')
    expect(adjustColor('#FF5733', withOffsets({ brightness: 100 }))).toBe('#FFFFFF')
    const base = hexToOklch('#FF5733').l
    expect(hexToOklch(adjustColor('#FF5733', withOffsets({ brightness: 20 }))).l).toBeGreaterThan(base)
    expect(hexToOklch(adjustColor('#FF5733', withOffsets({ brightness: -20 }))).l).toBeLessThan(base)
  })

  it('keeps grayscale neutrals neutral while changing lightness', () => {
    const adjusted = adjustColor('#808080', withOffsets({ brightness: 25 }))
    const [r, g, b] = channelValues(adjusted)
    expect(r).toBe(g)
    expect(g).toBe(b)
    expect(r).toBeGreaterThan(128)
  })
})

describe('adjustColor temperature', () => {
  it('pulls warm hues toward yellow-orange and cool hues toward blue-cyan', () => {
    for (const hex of HUE_SAMPLES) {
      const baseHue = hexToOklch(hex).h
      const warmHue = hexToOklch(adjustColor(hex, withOffsets({ temperature: 60 }))).h
      const coolHue = hexToOklch(adjustColor(hex, withOffsets({ temperature: -60 }))).h
      expect(hueDistance(warmHue, TEMPERATURE_TARGETS.warm)).toBeLessThan(
        hueDistance(baseHue, TEMPERATURE_TARGETS.warm),
      )
      expect(hueDistance(coolHue, TEMPERATURE_TARGETS.cool)).toBeLessThan(
        hueDistance(baseHue, TEMPERATURE_TARGETS.cool),
      )
    }
  })

  it('gently boosts chroma for chromatic colors and keeps neutrals neutral', () => {
    const muted = '#8B6A5A'
    const baseChroma = hexToOklch(muted).c
    const warm = adjustColor(muted, withOffsets({ temperature: 50 }))
    const cool = adjustColor(muted, withOffsets({ temperature: -50 }))
    expect(hexToOklch(warm).c).toBeGreaterThan(baseChroma)
    expect(hexToOklch(cool).c).toBeGreaterThan(baseChroma)
    expect(hexToOklch(warm).c / baseChroma).toBeLessThanOrEqual(1 + TEMPERATURE_CHROMA_BOOST)

    for (const temp of [-100, -40, 40, 100]) {
      const neutral = adjustColor('#808080', withOffsets({ temperature: temp }))
      const [r, g, b] = channelValues(neutral)
      expect(r).toBe(g)
      expect(g).toBe(b)
    }
  })
})

describe('adjustPalette and adjustSwatches', () => {
  it('stays deterministic, valid, and in order across offsets', () => {
    const offsets = withOffsets({ hue: 35, saturation: 20, brightness: -10, temperature: 40 })
    const first = adjustPalette(SAMPLE_COLORS, offsets)
    const second = adjustPalette(SAMPLE_COLORS, offsets)
    expect(first).toEqual(second)
    expect(first).toHaveLength(SAMPLE_COLORS.length)
    for (const hex of first) {
      expect(hex).toMatch(/^#[0-9A-F]{6}$/)
      expect(normalizeHex(hex)).toBe(hex)
    }
    const snapshot = [...SAMPLE_COLORS]
    adjustPalette(SAMPLE_COLORS, offsets)
    expect(SAMPLE_COLORS).toEqual(snapshot)
  })

  it('adjusts only unlocked swatches and leaves locked swatches untouched', () => {
    const swatches = [
      { id: 'a', hex: '#FF5733', locked: true },
      { id: 'b', hex: '#33FF57', locked: false },
      { id: 'c', hex: '#3357FF', locked: true },
      { id: 'd', hex: '#FFD166', locked: false },
    ]
    const offsets = withOffsets({ hue: 45, brightness: 10 })
    const result = adjustSwatches(swatches, offsets)
    expect(result[0]).toBe(swatches[0])
    expect(result[2]).toBe(swatches[2])
    expect(result[0].hex).toBe('#FF5733')
    expect(result[2].hex).toBe('#3357FF')
    expect(result[1].hex).toBe(adjustColor('#33FF57', offsets))
    expect(result[3].hex).toBe(adjustColor('#FFD166', offsets))
  })

  it('resolves manual overrides with lock protection, validation, and offset fallback', () => {
    const swatches = [
      { id: 'a', hex: '#FF5733', locked: false },
      { id: 'b', hex: '#33FF57', locked: false },
      { id: 'c', hex: '#3357FF', locked: true },
      { id: 'd', hex: '#FFD166', locked: false },
    ]
    const offsets = withOffsets({ hue: 45, brightness: 10 })
    const resolved = resolveAdjustedSwatches(swatches, offsets, {
      a: '#abcdef',
      b: 'not-a-color',
      c: '#000000',
    })

    expect(resolved[0]).toMatchObject({ hex: '#ABCDEF' })
    expect(resolved[1].hex).toBe(adjustColor('#33FF57', offsets))
    expect(resolved[2]).toBe(swatches[2])
    expect(resolved[3].hex).toBe(adjustColor('#FFD166', offsets))
    expect(resolved[0]).not.toBe(swatches[0])

    expect(hasAdjustmentOverrides({})).toBe(false)
    expect(hasAdjustmentOverrides({ a: '#ABCDEF' })).toBe(true)

    const unchanged = resolveAdjustedSwatches(swatches, ZERO_ADJUSTMENTS, { d: '#FFD166' })
    expect(unchanged[3]).toBe(swatches[3])
  })
})
