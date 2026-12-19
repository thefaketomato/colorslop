import { describe, expect, it } from 'vitest'
import {
  INK_DARK,
  INK_LIGHT,
  contrastRatio,
  hexToRgb,
  readableInk,
} from './color'
import { hexToOklch, hueDistance, isInSrgbGamut, maxChroma } from './oklch'
import {
  RAMP_STEPS,
  RAMP_TARGET_LIGHTNESS,
  buildRamp,
  formatRampText,
} from './ramps'

const BASES = [
  '#FF0000',
  '#00FF00',
  '#0000FF',
  '#FFFF00',
  '#FF5733',
  '#0D9488',
  '#7B2CBF',
  '#808080',
  '#000000',
  '#FFFFFF',
  '#F5E6CC',
]

describe('shade and tint ramps', () => {
  it('builds ordered, distinct 50–900 steps in OKLCH from lightest to darkest', () => {
    for (const baseHex of BASES) {
      const ramp = buildRamp(baseHex)
      expect(ramp.map((entry) => entry.step)).toEqual([...RAMP_STEPS])
      expect(ramp).toHaveLength(10)

      const lightnesses = ramp.map((entry) => hexToOklch(entry.hex).l)
      for (let index = 0; index < ramp.length; index += 1) {
        const entry = ramp[index]
        expect(entry.hex).toMatch(/^#[0-9A-F]{6}$/)
        expect(Math.abs(lightnesses[index] - RAMP_TARGET_LIGHTNESS[entry.step])).toBeLessThan(
          0.01,
        )
        if (index > 0) {
          expect(lightnesses[index]).toBeLessThan(lightnesses[index - 1])
        }
      }
      expect(new Set(ramp.map((entry) => entry.hex)).size).toBe(ramp.length)
      expect(lightnesses[0]).toBeGreaterThan(0.95)
      expect(lightnesses[lightnesses.length - 1]).toBeLessThan(0.25)
    }
  })

  it('keeps the base hue/chroma where the sRGB gamut allows and stays within gamut', () => {
    for (const baseHex of BASES) {
      const base = hexToOklch(baseHex)
      const ramp = buildRamp(baseHex)
      for (const entry of ramp) {
        const oklch = hexToOklch(entry.hex)
        expect(isInSrgbGamut(oklch)).toBe(true)
        expect(oklch.c).toBeLessThanOrEqual(maxChroma(oklch.l, oklch.h) + 0.002)
        expect(oklch.c).toBeLessThanOrEqual(base.c + 0.004)
      }
    }

    const redBase = hexToOklch('#FF0000')
    const redRamp = buildRamp('#FF0000')
    for (const entry of redRamp) {
      expect(hueDistance(hexToOklch(entry.hex).h, redBase.h)).toBeLessThan(6)
    }

    // Achromatic bases produce neutral (equal-channel) gray ramps.
    for (const grayHex of ['#000000', '#808080', '#FFFFFF']) {
      for (const entry of buildRamp(grayHex)) {
        const { r, g, b } = hexToRgb(entry.hex)
        expect(r).toBe(g)
        expect(g).toBe(b)
      }
    }
  })

  it('chooses legible ink labels with readable contrast for every ramp color', () => {
    for (const baseHex of BASES) {
      const ramp = buildRamp(baseHex)
      for (const entry of ramp) {
        const contrast = contrastRatio(entry.hex, entry.ink)
        expect(entry.ink).toBe(readableInk(entry.hex))
        expect(entry.inkContrast).toBeCloseTo(contrast, 10)
        expect(contrast).toBeGreaterThanOrEqual(4.5)
      }
      expect(ramp[0].ink).toBe(INK_DARK)
      expect(ramp[ramp.length - 1].ink).toBe(INK_LIGHT)
    }
  })

  it('formats the full ramp as copyable step/hex lines', () => {
    const ramp = buildRamp('#FF5733')
    expect(formatRampText(ramp)).toBe(
      ramp.map((entry) => `${entry.step}: ${entry.hex}`).join('\n'),
    )
    expect(formatRampText(ramp).split('\n')).toHaveLength(RAMP_STEPS.length)
  })

  it('rejects invalid hex input', () => {
    expect(() => buildRamp('not-a-color')).toThrow('Invalid hex color')
    expect(() => buildRamp('')).toThrow('Invalid hex color')
  })
})
