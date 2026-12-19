import { describe, expect, it } from 'vitest'
import {
  INK_DARK,
  INK_LIGHT,
  contrastRatio,
  hexToRgb,
  hslToHex,
  normalizeHex,
  readableInk,
  relativeLuminance,
  rgbToHex,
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
