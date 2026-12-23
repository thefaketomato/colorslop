import { describe, expect, it } from 'vitest'
import { normalizeHex } from './color'
import {
  ACHROMATOPSIA_LUMINANCE,
  COLOR_VISION_MODES,
  COLOR_VISION_OPTIONS,
  MACHADO_MATRICES,
  colorVisionLabel,
  isColorVisionMode,
  simulateColorVision,
  simulatePalette,
  simulateSwatches,
  type ColorVisionMode,
} from './colorVision'

const SAMPLES = [
  '#FF0000',
  '#00FF00',
  '#0000FF',
  '#FFFFFF',
  '#000000',
  '#FF5733',
  '#33FF57',
  '#3357FF',
  '#FFD166',
  '#7B2CBF',
  '#808080',
]

describe('color vision metadata', () => {
  it('lists Off and the four complete deficiency modes', () => {
    expect(COLOR_VISION_MODES).toEqual([
      'off',
      'protanopia',
      'deuteranopia',
      'tritanopia',
      'achromatopsia',
    ])
    expect(COLOR_VISION_OPTIONS.map((option) => option.id)).toEqual(COLOR_VISION_MODES)
    expect(COLOR_VISION_OPTIONS.map((option) => option.label)).toEqual([
      'Off',
      'Protanopia',
      'Deuteranopia',
      'Tritanopia',
      'Achromatopsia',
    ])
    expect(colorVisionLabel('deuteranopia')).toBe('Deuteranopia')
    expect(isColorVisionMode('tritanopia')).toBe(true)
    expect(isColorVisionMode('severity')).toBe(false)
  })
})

describe('simulateColorVision', () => {
  it('is an identity (normalized) when off', () => {
    for (const hex of SAMPLES) {
      expect(simulateColorVision(hex, 'off')).toBe(normalizeHex(hex))
    }
    expect(simulateColorVision('ff5733', 'off')).toBe('#FF5733')
  })

  it('throws on invalid input like the other color helpers', () => {
    expect(() => simulateColorVision('not-a-color', 'deuteranopia')).toThrow(
      'Invalid hex color',
    )
  })

  it('leaves white, black, and neutral gray unchanged for every mode', () => {
    for (const mode of COLOR_VISION_MODES) {
      expect(simulateColorVision('#FFFFFF', mode)).toBe('#FFFFFF')
      expect(simulateColorVision('#000000', mode)).toBe('#000000')
      expect(simulateColorVision('#808080', mode)).toBe('#808080')
    }
  })

  it('achromatopsia yields equal RGB channels based on relative luminance', () => {
    for (const hex of SAMPLES) {
      const simulated = simulateColorVision(hex, 'achromatopsia')
      expect(simulated).toMatch(/^#[0-9A-F]{6}$/)
      expect(simulated.slice(1, 3)).toBe(simulated.slice(3, 5))
      expect(simulated.slice(3, 5)).toBe(simulated.slice(5, 7))
    }
    // Pure channels map to their luminance weights: green is brightest, blue darkest.
    expect(simulateColorVision('#FF0000', 'achromatopsia')).toBe('#7F7F7F')
    expect(simulateColorVision('#00FF00', 'achromatopsia')).toBe('#DCDCDC')
    expect(simulateColorVision('#0000FF', 'achromatopsia')).toBe('#4C4C4C')
    expect(ACHROMATOPSIA_LUMINANCE.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(
      1,
      10,
    )
  })

  it('matches the Machado et al. reference vectors and preserves coincident neutrals', () => {
    for (const mode of ['protanopia', 'deuteranopia', 'tritanopia'] as const) {
      const matrix = MACHADO_MATRICES[mode]
      for (const row of matrix) {
        expect(row[0] + row[1] + row[2]).toBeCloseTo(1, 5)
      }
    }
    expect(simulateColorVision('#FF0000', 'protanopia')).toBe('#6D5F00')
    expect(simulateColorVision('#FF0000', 'deuteranopia')).toBe('#A39000')
    expect(simulateColorVision('#FF0000', 'tritanopia')).toBe('#FF000F')
    expect(simulateColorVision('#0000FF', 'protanopia')).toBe('#0059FF')
    expect(simulateColorVision('#0000FF', 'deuteranopia')).toBe('#003DFB')
    expect(simulateColorVision('#0000FF', 'tritanopia')).toBe('#006B96')
  })

  it('gamut-maps every output back to a valid uppercase six-digit hex color', () => {
    const modes = COLOR_VISION_MODES.filter((mode) => mode !== 'off')
    for (const mode of modes as ColorVisionMode[]) {
      for (const hex of SAMPLES) {
        const simulated = simulateColorVision(hex, mode)
        expect(simulated).toMatch(/^#[0-9A-F]{6}$/)
        expect(normalizeHex(simulated)).toBe(simulated)
      }
    }
  })

  it('simulates a whole palette in order without mutating the source', () => {
    const source = ['#FF0000', '#00FF00', '#0000FF']
    const snapshot = [...source]
    expect(simulatePalette(source, 'off')).toEqual(source)
    expect(simulatePalette(source, 'deuteranopia')).toEqual(
      source.map((hex) => simulateColorVision(hex, 'deuteranopia')),
    )
    expect(source).toEqual(snapshot)
  })

  it('simulates unlocked swatches only and leaves locked swatches unchanged', () => {
    const swatches = [
      { hex: '#FF0000', locked: false },
      { hex: '#00FF00', locked: true },
      { hex: '#0000FF', locked: false },
    ]
    expect(simulateSwatches(swatches, 'protanopia')).toEqual([
      simulateColorVision('#FF0000', 'protanopia'),
      '#00FF00',
      simulateColorVision('#0000FF', 'protanopia'),
    ])
    expect(simulateSwatches(swatches, 'off')).toEqual(['#FF0000', '#00FF00', '#0000FF'])
    expect(swatches).toEqual([
      { hex: '#FF0000', locked: false },
      { hex: '#00FF00', locked: true },
      { hex: '#0000FF', locked: false },
    ])
  })
})
