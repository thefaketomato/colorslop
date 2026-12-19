import { describe, expect, it } from 'vitest'
import {
  chromaFraction,
  chromaFromFraction,
  deltaEHex,
  deltaEOK,
  gamutMapOklch,
  hexToOklch,
  hueDistance,
  isInSrgbGamut,
  maxChroma,
  normalizeHue,
  oklabToHex,
  oklabToOklch,
  oklchToHex,
  rgbToOklab,
  signedAngle,
} from './oklch'

const HEX = /^#[0-9A-F]{6}$/

describe('angle helpers', () => {
  it('normalizes hues into [0, 360)', () => {
    expect(normalizeHue(0)).toBe(0)
    expect(normalizeHue(360)).toBe(0)
    expect(normalizeHue(-30)).toBe(330)
    expect(normalizeHue(725)).toBe(5)
  })

  it('computes signed and unsigned angular distances', () => {
    expect(signedAngle(270)).toBe(-90)
    expect(signedAngle(180)).toBe(-180)
    expect(signedAngle(-270)).toBe(90)
    expect(hueDistance(350, 10)).toBe(20)
    expect(hueDistance(10, 200)).toBe(170)
    expect(hueDistance(0, 180)).toBe(180)
  })
})

describe('OKLCH conversion', () => {
  it('converts known colors accurately', () => {
    const red = hexToOklch('#FF0000')
    expect(red.l).toBeCloseTo(0.627955, 4)
    expect(red.c).toBeCloseTo(0.257683, 4)
    expect(red.h).toBeCloseTo(29.2339, 2)

    const gray = hexToOklch('#808080')
    expect(gray.c).toBeLessThan(0.001)
    expect(gray.h).toBe(0)
  })

  it('round-trips sRGB hex colors, including gamut corners', () => {
    for (const hex of [
      '#FF5733',
      '#000000',
      '#FFFFFF',
      '#7F7F7F',
      '#264653',
      '#E9C46A',
      '#7B2CBF',
      '#FF0000',
      '#00FF00',
      '#0000FF',
      '#00FFFF',
      '#FF00FF',
      '#FFFF00',
    ]) {
      expect(oklchToHex(hexToOklch(hex))).toBe(hex)
    }
  })

  it('rejects invalid hex input', () => {
    expect(() => hexToOklch('not-a-color')).toThrow('Invalid hex color')
  })

  it('converts between 8-bit RGB, OKLab, and OKLCH', () => {
    const redByRgb = oklabToOklch(rgbToOklab({ r: 255, g: 0, b: 0 }))
    const redByHex = hexToOklch('#FF0000')
    expect(redByRgb.l).toBeCloseTo(redByHex.l, 6)
    expect(redByRgb.c).toBeCloseTo(redByHex.c, 6)
    expect(redByRgb.h).toBeCloseTo(redByHex.h, 4)

    // Round-trip through OKLab should reproduce the hex color.
    const lab = rgbToOklab({ r: 38, g: 70, b: 83 })
    expect(oklabToHex(lab)).toBe('#264653')

    const grayLab = rgbToOklab({ r: 128, g: 128, b: 128 })
    expect(oklabToOklch(grayLab).c).toBeLessThan(1e-3)
    expect(oklabToOklch(grayLab).h).toBe(0)

    // Channels are clamped before conversion.
    expect(oklabToOklch(rgbToOklab({ r: 300, g: -10, b: 0 }))).toEqual(redByRgb)
  })
})

describe('gamut handling', () => {
  it('finds the chroma ceiling at constant lightness and hue', () => {
    expect(maxChroma(0, 30)).toBe(0)
    expect(maxChroma(1, 30)).toBe(0)

    const l = 0.628
    const h = 29.234
    const ceiling = maxChroma(l, h)
    expect(ceiling).toBeGreaterThan(0.2)
    expect(ceiling).toBeLessThan(0.3)
    expect(isInSrgbGamut({ l, c: ceiling, h })).toBe(true)
    expect(isInSrgbGamut({ l, c: ceiling * 1.02, h })).toBe(false)
  })

  it('computes chroma as a fraction of the gamut ceiling', () => {
    expect(chromaFromFraction(0.65, 140, 0)).toBe(0)
    expect(chromaFromFraction(0.65, 140, 2)).toBeCloseTo(maxChroma(0.65, 140), 8)
    expect(chromaFromFraction(0.65, 140, -1)).toBe(0)

    const red = hexToOklch('#FF0000')
    expect(chromaFraction(red)).toBeCloseTo(1, 2)
    expect(chromaFraction(oklchToFractionColor(0.6, 0.4, 100))).toBeCloseTo(0.4, 2)
  })

  it('gamut-maps by reducing chroma while preserving lightness and hue', () => {
    const outOfGamut = { l: 0.7, c: 0.4, h: 30 }
    expect(isInSrgbGamut(outOfGamut)).toBe(false)

    const mapped = gamutMapOklch(outOfGamut)
    expect(mapped.l).toBe(0.7)
    expect(mapped.h).toBe(30)
    expect(mapped.c).toBeLessThan(0.4)
    expect(isInSrgbGamut(mapped)).toBe(true)
  })

  it('always produces valid in-gamut hex colors at extreme lightness and chroma', () => {
    for (const lightness of [0, 0.02, 0.25, 0.5, 0.75, 0.98, 1]) {
      for (const hue of [0, 60, 120, 180, 240, 300]) {
        for (const chroma of [0, 0.1, 0.3, 0.5]) {
          const color = { l: lightness, c: chroma, h: hue }
          const hex = oklchToHex(color)
          expect(hex).toMatch(HEX)
          expect(isInSrgbGamut(gamutMapOklch(color))).toBe(true)
        }
      }
    }
  })
})

function oklchToFractionColor(lightness: number, fraction: number, hue: number) {
  return { l: lightness, c: chromaFromFraction(lightness, hue, fraction), h: hue }
}

describe('perceptual distance', () => {
  it('is zero for identical colors and symmetric', () => {
    const first = { l: 0.6, c: 0.12, h: 200 }
    const second = { l: 0.7, c: 0.16, h: 80 }
    expect(deltaEOK(first, first)).toBe(0)
    expect(deltaEOK(first, second)).toBeCloseTo(deltaEOK(second, first), 10)
    expect(deltaEOK(first, second)).toBeGreaterThan(0.1)
  })

  it('compares hex colors in OKLab', () => {
    expect(deltaEHex('#FF0000', '#FF0000')).toBe(0)
    expect(deltaEHex('#000000', '#FFFFFF')).toBeCloseTo(1, 3)
    expect(deltaEHex('#FF0000', '#EE0000')).toBeLessThan(deltaEHex('#FF0000', '#00FF00'))
  })

  it('places equally spaced OKLCH colors at equal OKLab distances along lightness', () => {
    const dark = { l: 0.3, c: 0, h: 0 }
    const mid = { l: 0.5, c: 0, h: 0 }
    const light = { l: 0.7, c: 0, h: 0 }
    expect(deltaEOK(dark, mid)).toBeCloseTo(deltaEOK(mid, light), 6)
  })
})
