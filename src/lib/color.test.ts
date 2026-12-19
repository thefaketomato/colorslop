import { describe, expect, it } from 'vitest'
import {
  INK_DARK,
  INK_LIGHT,
  contrastRatio,
  hexToRgb,
  hslToHex,
  hsvToHex,
  normalizeHex,
  readableInk,
  relativeLuminance,
  rgbToHex,
  rgbToHsv,
} from './color'

describe('normalizeHex', () => {
  it('normalizes six-digit hex values', () => {
    expect(normalizeHex('#ff5733')).toBe('#FF5733')
    expect(normalizeHex('33ff57')).toBe('#33FF57')
    expect(normalizeHex('  #AbCdEf  ')).toBe('#ABCDEF')
  })

  it('expands three-digit shorthand', () => {
    expect(normalizeHex('#0f8')).toBe('#00FF88')
    expect(normalizeHex('abc')).toBe('#AABBCC')
  })

  it('rejects malformed input', () => {
    expect(normalizeHex('')).toBeNull()
    expect(normalizeHex('#12')).toBeNull()
    expect(normalizeHex('#12345')).toBeNull()
    expect(normalizeHex('#1234567')).toBeNull()
    expect(normalizeHex('#GGGGGG')).toBeNull()
    expect(normalizeHex('red')).toBeNull()
    expect(normalizeHex('#123 456')).toBeNull()
  })
})

describe('rgb conversion', () => {
  it('converts hex to rgb', () => {
    expect(hexToRgb('#FF5733')).toEqual({ r: 255, g: 87, b: 51 })
    expect(hexToRgb('#000000')).toEqual({ r: 0, g: 0, b: 0 })
    expect(hexToRgb('#FFFFFF')).toEqual({ r: 255, g: 255, b: 255 })
  })

  it('throws on invalid hex', () => {
    expect(() => hexToRgb('nope')).toThrow('Invalid hex color')
  })

  it('round-trips and clamps rgb channels', () => {
    expect(rgbToHex({ r: 255, g: 87, b: 51 })).toBe('#FF5733')
    expect(rgbToHex({ r: -10, g: 300, b: 16.6 })).toBe('#00FF11')
  })

  it('converts hsl to hex', () => {
    expect(hslToHex(0, 100, 50)).toBe('#FF0000')
    expect(hslToHex(120, 100, 50)).toBe('#00FF00')
    expect(hslToHex(240, 100, 50)).toBe('#0000FF')
    expect(hslToHex(360, 100, 50)).toBe('#FF0000')
    expect(hslToHex(-120, 100, 50)).toBe('#0000FF')
    expect(hslToHex(0, 0, 100)).toBe('#FFFFFF')
    expect(hslToHex(0, 0, 0)).toBe('#000000')
    expect(hslToHex(0, 0, 50)).toBe('#808080')
  })
})

describe('hsv conversion', () => {
  it('converts rgb to hsv', () => {
    expect(rgbToHsv({ r: 255, g: 0, b: 0 })).toEqual({ h: 0, s: 100, v: 100 })
    expect(rgbToHsv({ r: 0, g: 255, b: 0 })).toEqual({ h: 120, s: 100, v: 100 })
    expect(rgbToHsv({ r: 0, g: 0, b: 255 })).toEqual({ h: 240, s: 100, v: 100 })
    expect(rgbToHsv({ r: 255, g: 255, b: 255 })).toEqual({ h: 0, s: 0, v: 100 })
    expect(rgbToHsv({ r: 0, g: 0, b: 0 })).toEqual({ h: 0, s: 0, v: 0 })
    expect(rgbToHsv({ r: 128, g: 128, b: 128 })).toMatchObject({ h: 0, s: 0 })
    expect(rgbToHsv({ r: 128, g: 128, b: 128 }).v).toBeCloseTo(50.196, 2)
  })

  it('converts hsv to hex', () => {
    expect(hsvToHex(0, 100, 100)).toBe('#FF0000')
    expect(hsvToHex(120, 100, 100)).toBe('#00FF00')
    expect(hsvToHex(240, 100, 100)).toBe('#0000FF')
    expect(hsvToHex(360, 100, 100)).toBe('#FF0000')
    expect(hsvToHex(-120, 100, 100)).toBe('#0000FF')
    expect(hsvToHex(0, 0, 100)).toBe('#FFFFFF')
    expect(hsvToHex(0, 100, 0)).toBe('#000000')
    expect(hsvToHex(0, 0, 50)).toBe('#808080')
  })

  it('clamps out-of-range saturation and value', () => {
    expect(hsvToHex(0, 200, 100)).toBe('#FF0000')
    expect(hsvToHex(0, -20, 100)).toBe('#FFFFFF')
    expect(hsvToHex(0, 100, 200)).toBe('#FF0000')
    expect(hsvToHex(0, 100, -5)).toBe('#000000')
  })

  it('round-trips representative rgb values through hsv', () => {
    for (const color of [
      { r: 255, g: 87, b: 51 },
      { r: 56, g: 102, b: 65 },
      { r: 12, g: 34, b: 56 },
      { r: 242, g: 232, b: 207 },
    ]) {
      const hsv = rgbToHsv(color)
      expect(hsvToHex(hsv.h, hsv.s, hsv.v)).toBe(rgbToHex(color))
    }
  })
})

describe('contrast and readable ink', () => {
  it('computes relative luminance extremes', () => {
    expect(relativeLuminance('#000000')).toBe(0)
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 5)
  })

  it('computes WCAG contrast ratios symmetrically', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5)
    expect(contrastRatio('#FF5733', '#FF5733')).toBeCloseTo(1, 5)
  })

  it('chooses dark ink on light colors and light ink on dark colors', () => {
    expect(readableInk('#FFE600')).toBe(INK_DARK)
    expect(readableInk('#FFFFFF')).toBe(INK_DARK)
    expect(readableInk('#0A1A3A')).toBe(INK_LIGHT)
    expect(readableInk('#000000')).toBe(INK_LIGHT)
  })

  it('picks the higher-contrast ink for arbitrary colors', () => {
    for (const hex of ['#FF5733', '#33FF57', '#3357FF', '#777777', '#F2E8CF', '#386641']) {
      const chosen = readableInk(hex)
      const chosenRatio = contrastRatio(hex, chosen)
      const other = chosen === INK_LIGHT ? INK_DARK : INK_LIGHT
      expect(chosenRatio).toBeGreaterThanOrEqual(contrastRatio(hex, other))
    }
  })
})
