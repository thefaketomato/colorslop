import { describe, expect, it } from 'vitest'
import {
  ACHROMATIC_CHROMA,
  isChromaticHex,
  isValidAnchorIndex,
  resolveHarmonyAnchor,
} from './anchor'
import { hexToOklch } from './oklch'

const swatch = (hex: string, locked = true) => ({ hex, locked })

describe('anchor eligibility helpers', () => {
  it('distinguishes chromatic colors from neutrals', () => {
    expect(isChromaticHex('#FF0000')).toBe(true)
    expect(isChromaticHex('#808080')).toBe(false)
    expect(isChromaticHex('#FFFFFF')).toBe(false)
    expect(hexToOklch('#808080').c).toBeLessThan(ACHROMATIC_CHROMA)
  })

  it('accepts only integer indexes within the palette range', () => {
    expect(isValidAnchorIndex(0, 3)).toBe(true)
    expect(isValidAnchorIndex(2, 3)).toBe(true)
    expect(isValidAnchorIndex(3, 3)).toBe(false)
    expect(isValidAnchorIndex(-1, 3)).toBe(false)
    expect(isValidAnchorIndex(1.5, 3)).toBe(false)
    expect(isValidAnchorIndex(Number.NaN, 3)).toBe(false)
    expect(isValidAnchorIndex(null, 3)).toBe(false)
  })
})

describe('resolveHarmonyAnchor', () => {
  it('uses an explicit locked chromatic swatch over the first lock', () => {
    const swatches = [swatch('#FF0000'), swatch('#00FF00')]
    const resolved = resolveHarmonyAnchor(swatches, 1)
    expect(resolved).toEqual({
      index: 1,
      hue: hexToOklch('#00FF00').h,
      source: 'explicit',
    })
  })

  it('falls back to the first locked chromatic swatch when Automatic', () => {
    const swatches = [
      swatch('#808080'),
      swatch('#0000FF', false),
      swatch('#FF0000'),
      swatch('#00FF00'),
    ]
    expect(resolveHarmonyAnchor(swatches)).toEqual({
      index: 2,
      hue: hexToOklch('#FF0000').h,
      source: 'lock',
    })
    expect(resolveHarmonyAnchor(swatches, null).source).toBe('lock')
  })

  it('ignores explicit anchors that are unlocked, achromatic, or out of range', () => {
    const swatches = [
      swatch('#00FF00', true),
      swatch('#FF0000', false),
      swatch('#CCCCCC', true),
    ]
    for (const invalid of [1, 2, 5, -1]) {
      const resolved = resolveHarmonyAnchor(swatches, invalid)
      expect(resolved).toEqual({
        index: 0,
        hue: hexToOklch('#00FF00').h,
        source: 'lock',
      })
    }
  })

  it('returns no hue when nothing locked is chromatic', () => {
    expect(resolveHarmonyAnchor([])).toEqual({ index: null, hue: null, source: 'random' })
    expect(
      resolveHarmonyAnchor([swatch('#FFFFFF'), swatch('#FF0000', false), swatch('#404040')], 1),
    ).toEqual({ index: null, hue: null, source: 'random' })
  })
})
