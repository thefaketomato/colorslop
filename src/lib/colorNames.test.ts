import { describe, expect, it } from 'vitest'
import {
  COLOR_NAME_COUNT,
  COLOR_NAME_LIST_VARIANT,
  colorNameForHex,
  createColorNameLookup,
} from './colorNames'

describe('color name lookup', () => {
  const lookup = createColorNameLookup([
    { name: 'Black', hex: '#000000' },
    { name: 'Red', hex: '#FF0000' },
    { name: 'Lime', hex: '#00FF00' },
    { name: 'Blue', hex: '#0000FF' },
    { name: 'White', hex: '#FFFFFF' },
    { name: 'Invalid', hex: 'not-a-color' },
    { name: '  ', hex: '#123456' },
  ])

  it('returns exact matches and normalizes hex input', () => {
    expect(lookup('#FF0000')).toBe('Red')
    expect(lookup('ff0000')).toBe('Red')
    expect(lookup('#f00')).toBe('Red')
    expect(lookup('#000000')).toBe('Black')
    // The first valid entry wins when duplicate hex values are supplied.
    expect(createColorNameLookup([
      { name: 'First', hex: '#ABCDEF' },
      { name: 'Second', hex: '#abcdef' },
    ])('#ABCDEF')).toBe('First')
  })

  it('finds the nearest entry using squared RGB distance for arbitrary colors', () => {
    expect(lookup('#FA0000')).toBe('Red')
    expect(lookup('#00F000')).toBe('Lime')
    expect(lookup('#0000F0')).toBe('Blue')
    expect(lookup('#050505')).toBe('Black')
    expect(lookup('#FAFAFA')).toBe('White')
    expect(lookup('#FEFEFE')).toBe('White')
    expect(lookup('#010101')).toBe('Black')
    // Deterministic repeated lookups use the cached result.
    expect(lookup('#F08080')).toBe(lookup('#F08080'))
  })

  it('rejects invalid input and empty datasets safely', () => {
    expect(() => lookup('nope')).toThrow('Invalid hex color')
    expect(() => createColorNameLookup([])('#FF0000')).toThrow(
      'No valid color names available',
    )
    expect(() =>
      createColorNameLookup([{ name: 'Invalid', hex: '#GGGGGG' }])('#FF0000'),
    ).toThrow('No valid color names available')
  })
})

describe('bundled color-name list', () => {
  it('uses the variant selected by the Vite mode', () => {
    const expected = import.meta.env.VITE_COLOR_NAME_LIST === 'full' ? 'full' : 'bestof'
    expect(COLOR_NAME_LIST_VARIANT).toBe(expected)
    expect(COLOR_NAME_COUNT).toBeGreaterThanOrEqual(expected === 'full' ? 30000 : 5000)
  })

  it('names standard colors consistently across both datasets', () => {
    expect(colorNameForHex('#FF0000')).toBe('Red')
    expect(colorNameForHex('#00FF00')).toBe('Green')
    expect(colorNameForHex('#0000FF')).toBe('Blue')
    expect(colorNameForHex('#FFFF00')).toBe('Yellow')
    expect(colorNameForHex('#00FFFF')).toBe('Cyan')
    expect(colorNameForHex('#FF00FF')).toBe('Magenta')
    expect(colorNameForHex('#000000')).toBe('Black')
    expect(colorNameForHex('#FFFFFF')).toBe('White')
  })

  it('returns a non-empty deterministic name for arbitrary colors', () => {
    const first = colorNameForHex('#123456')
    expect(first.trim().length).toBeGreaterThan(0)
    expect(colorNameForHex('#123456')).toBe(first)
  })
})
