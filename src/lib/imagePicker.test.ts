import { describe, expect, it } from 'vitest'
import {
  findColorLocations,
  normalizeImagePoint,
  sampleImagePixel,
} from './imagePicker'

type Pixel = readonly [number, number, number, number?]

function toRgba(pixels: readonly Pixel[]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(pixels.length * 4)
  pixels.forEach(([r, g, b, a = 255], index) => {
    data[index * 4] = r
    data[index * 4 + 1] = g
    data[index * 4 + 2] = b
    data[index * 4 + 3] = a
  })
  return data
}

const RED: Pixel = [255, 0, 0]
const GREEN: Pixel = [0, 255, 0]
const BLUE: Pixel = [0, 0, 255]

describe('findColorLocations', () => {
  it('returns deterministic normalized representative pixels for each color', () => {
    // 4x1: red, red, blue, transparent
    const pixels = toRgba([RED, RED, BLUE, [0, 255, 0, 0]])
    const first = findColorLocations(pixels, 4, 1, ['#FF0000', '#0000FF'])
    expect(first).toEqual([
      { x: 0.125, y: 0.5 },
      { x: 0.625, y: 0.5 },
    ])
    expect(findColorLocations(pixels, 4, 1, ['#FF0000', '#0000FF'])).toEqual(first)
  })

  it('assigns pixels by nearest OKLab color and picks the closest representative pixel', () => {
    // Red-ish pixels vary; the closest exact assignment wins for red, while blue
    // gets its own exact pixel.
    const pixels = toRgba([
      [240, 10, 10],
      [255, 0, 0],
      [0, 0, 255],
      [0, 0, 200],
    ])
    const locations = findColorLocations(pixels, 4, 1, ['#FF0000', '#0000FF'])
    expect(locations[0]).toEqual({ x: 0.375, y: 0.5 })
    expect(locations[1]).toEqual({ x: 0.625, y: 0.5 })
  })

  it('falls back to the nearest visible pixel for synthesized colors with no assigned pixels', () => {
    const pixels = toRgba([RED, RED])
    const locations = findColorLocations(pixels, 2, 1, ['#FF0000', '#00FF00'])
    expect(locations[0]).toEqual({ x: 0.25, y: 0.5 })
    expect(locations[1]).toEqual({ x: 0.25, y: 0.5 })
  })

  it('handles multiple rows, alpha thresholds, invalid inputs, and empty colors safely', () => {
    const pixels = toRgba([
      RED,
      [0, 0, 0, 0],
      [0, 255, 0, 100],
      BLUE,
    ])
    const locations = findColorLocations(pixels, 2, 2, ['#FF0000', '#00FF00', '#0000FF'])
    expect(locations[0]).toEqual({ x: 0.25, y: 0.25 })
    // The low-alpha green pixel is hidden at the default threshold, so green
    // falls back to its nearest visible pixel.
    expect(locations[1]).toEqual({ x: 0.25, y: 0.25 })
    expect(locations[2]).toEqual({ x: 0.75, y: 0.75 })

    const withThreshold = findColorLocations(pixels, 2, 2, ['#00FF00'], {
      alphaThreshold: 50,
    })
    expect(withThreshold[0]).toEqual({ x: 0.25, y: 0.75 })

    expect(findColorLocations(pixels, 2, 2, [])).toEqual([])
    expect(findColorLocations(new Uint8ClampedArray(4), 2, 2, ['#FF0000'])).toEqual([null])
    expect(findColorLocations(pixels, 0, 2, ['#FF0000'])).toEqual([null])
    const transparent = toRgba([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ])
    expect(findColorLocations(transparent, 2, 1, ['#FF0000'])).toEqual([null])
  })
})

describe('sampleImagePixel', () => {
  it('samples the decoded pixel at normalized coordinates and clamps edges', () => {
    const pixels = toRgba([RED, GREEN, BLUE, [255, 255, 255]])
    expect(sampleImagePixel(pixels, 2, 2, { x: 0.25, y: 0.25 })).toBe('#FF0000')
    expect(sampleImagePixel(pixels, 2, 2, { x: 0.75, y: 0.25 })).toBe('#00FF00')
    expect(sampleImagePixel(pixels, 2, 2, { x: 0.25, y: 0.75 })).toBe('#0000FF')
    expect(sampleImagePixel(pixels, 2, 2, { x: 0.75, y: 0.75 })).toBe('#FFFFFF')
    expect(sampleImagePixel(pixels, 2, 2, { x: -1, y: -1 })).toBe('#FF0000')
    expect(sampleImagePixel(pixels, 2, 2, { x: 2, y: 2 })).toBe('#FFFFFF')
  })

  it('returns null for transparent pixels, invalid points, and invalid buffers', () => {
    const pixels = toRgba([RED, [0, 0, 255, 30]])
    expect(sampleImagePixel(pixels, 2, 1, { x: 0.75, y: 0.5 })).toBeNull()
    expect(sampleImagePixel(pixels, 2, 1, { x: 0.75, y: 0.5 }, { alphaThreshold: 20 })).toBe(
      '#0000FF',
    )
    expect(sampleImagePixel(pixels, 2, 1, { x: Number.NaN, y: 0.5 })).toBeNull()
    expect(sampleImagePixel(new Uint8ClampedArray(4), 2, 1, { x: 0.5, y: 0.5 })).toBeNull()
    expect(sampleImagePixel(pixels, 2, 0, { x: 0.5, y: 0.5 })).toBeNull()
  })
})

describe('normalizeImagePoint', () => {
  it('converts client coordinates to clamped normalized coordinates', () => {
    const rect = { left: 100, top: 50, width: 200, height: 100 }
    expect(normalizeImagePoint(200, 100, rect)).toEqual({ x: 0.5, y: 0.5 })
    expect(normalizeImagePoint(0, 0, rect)).toEqual({ x: 0, y: 0 })
    expect(normalizeImagePoint(500, 500, rect)).toEqual({ x: 1, y: 1 })
  })

  it('returns null for zero-sized or non-finite rects and points', () => {
    expect(normalizeImagePoint(10, 10, { left: 0, top: 0, width: 0, height: 10 })).toBeNull()
    expect(normalizeImagePoint(10, 10, { left: 0, top: 0, width: 10, height: 0 })).toBeNull()
    expect(normalizeImagePoint(Number.NaN, 10, { left: 0, top: 0, width: 10, height: 10 })).toBeNull()
  })
})
