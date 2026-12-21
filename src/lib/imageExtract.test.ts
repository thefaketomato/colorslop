import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EXTRACTION_SEED,
  ImageExtractionError,
  createSeededRandom,
  extractPaletteFromRgba,
} from './imageExtract'

const HEX = /^#[0-9A-F]{6}$/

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

const RED: Pixel = [255, 0, 0, 255]
const GREEN: Pixel = [0, 255, 0, 255]
const BLUE: Pixel = [0, 0, 255, 255]
const WHITE: Pixel = [255, 255, 255, 255]
const GRAY: Pixel = [128, 128, 128, 255]

function solid(width: number, height: number, pixel: Pixel) {
  return {
    width,
    height,
    pixels: toRgba(Array.from({ length: width * height }, () => pixel)),
  }
}

function gradient(width: number, height: number) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4
      data[index] = Math.round((x / (width - 1)) * 255)
      data[index + 1] = Math.round((y / (height - 1)) * 255)
      data[index + 2] = Math.round(((x + y) / (width + height - 2)) * 255)
      data[index + 3] = 255
    }
  }
  return { width, height, pixels: data }
}

describe('extractPaletteFromRgba', () => {
  it('recovers dominant exact colors in dominance order', () => {
    // 6 pixels: red x3, green x2, blue x1
    const pixels = toRgba([RED, RED, RED, GREEN, GREEN, BLUE])
    const result = extractPaletteFromRgba(pixels, 6, 1, { count: 3 })

    expect(result.colors).toEqual(['#FF0000', '#00FF00', '#0000FF'])
    expect(result.synthesizedCount).toBe(0)
    expect(result.clusterCount).toBe(3)
  })

  it('returns the requested number of unique valid colors for fewer clusters', () => {
    const pixels = toRgba([RED, RED, GREEN, BLUE, WHITE, GRAY])
    for (const count of [1, 2, 3, 4, 5, 6, 8, 16]) {
      const result = extractPaletteFromRgba(pixels, 6, 1, { count })
      expect(result.colors).toHaveLength(count)
      expect(new Set(result.colors).size).toBe(count)
      for (const hex of result.colors) expect(hex).toMatch(HEX)
      expect(result.colors[0]).toMatch(HEX)
    }
  })

  it('is deterministic for the default seed and for an injected RNG', () => {
    const pixels = toRgba([RED, RED, GREEN, BLUE, BLUE, BLUE, WHITE, GRAY])
    const first = extractPaletteFromRgba(pixels, 8, 1, { count: 4 })
    const second = extractPaletteFromRgba(pixels, 8, 1, { count: 4 })
    expect(second).toEqual(first)

    const seededA = extractPaletteFromRgba(pixels, 8, 1, { count: 4, random: createSeededRandom(123) })
    const seededB = extractPaletteFromRgba(pixels, 8, 1, { count: 4, random: createSeededRandom(123) })
    expect(seededB).toEqual(seededA)
  })

  it('accepts a 32-bit seed option that matches createSeededRandom(seed)', () => {
    const image = gradient(8, 8)

    const defaultPalette = extractPaletteFromRgba(image.pixels, image.width, image.height, {
      count: 3,
    })
    const explicitDefault = extractPaletteFromRgba(image.pixels, image.width, image.height, {
      count: 3,
      seed: DEFAULT_EXTRACTION_SEED,
    })
    expect(explicitDefault).toEqual(defaultPalette)

    // The default seed is 0x51f15e, so seeds 1 and 123 should visibly change the clusters.
    const seed123 = extractPaletteFromRgba(image.pixels, image.width, image.height, {
      count: 3,
      seed: 123,
    })
    const injectedA = extractPaletteFromRgba(image.pixels, image.width, image.height, {
      count: 3,
      random: createSeededRandom(123),
    })
    const injectedB = extractPaletteFromRgba(image.pixels, image.width, image.height, {
      count: 3,
      random: createSeededRandom(123),
    })
    expect(seed123).toEqual(injectedA)
    expect(injectedB).toEqual(seed123)
    expect(seed123.colors).not.toEqual(defaultPalette.colors)
    for (const hex of seed123.colors) expect(hex).toMatch(HEX)

    const seed1 = extractPaletteFromRgba(image.pixels, image.width, image.height, {
      count: 3,
      seed: 1,
    })
    expect(seed1.colors).not.toEqual(defaultPalette.colors)
    expect(seed1.colors).not.toEqual(seed123.colors)

    // `random` still takes precedence over `seed` when both are supplied.
    const injectedOverride = extractPaletteFromRgba(image.pixels, image.width, image.height, {
      count: 3,
      seed: 123,
      random: createSeededRandom(1),
    })
    expect(injectedOverride).toEqual(seed1)
  })

  it('ignores transparent and low-alpha pixels', () => {
    const pixels = toRgba([
      [0, 255, 0, 0],
      [0, 255, 0, 60],
      RED,
      GREEN,
    ])
    const result = extractPaletteFromRgba(pixels, 4, 1, { count: 2 })
    expect(new Set(result.colors)).toEqual(new Set(['#FF0000', '#00FF00']))
    expect(result.synthesizedCount).toBe(0)
  })

  it('honors a custom alpha threshold', () => {
    const pixels = toRgba([GREEN, GREEN, GREEN, [0, 255, 0, 100], RED])
    const opaqueOnly = extractPaletteFromRgba(pixels, 5, 1, { count: 2 })
    expect(opaqueOnly.colors).toContain('#FF0000')
    expect(opaqueOnly.colors).toContain('#00FF00')

    const transparentImage = toRgba([
      [0, 255, 0, 0],
      [0, 0, 255, 100],
    ])
    expect(() => extractPaletteFromRgba(transparentImage, 2, 1, { count: 2 })).toThrow(
      ImageExtractionError,
    )
    const included = extractPaletteFromRgba(transparentImage, 2, 1, {
      count: 2,
      alphaThreshold: 50,
    })
    expect(included.colors).toHaveLength(2)
    expect(included.colors).toContain('#0000FF')
  })

  it('throws a typed error when every pixel is transparent', () => {
    const pixels = toRgba([
      [255, 0, 0, 0],
      [0, 0, 255, 64],
    ])
    try {
      extractPaletteFromRgba(pixels, 2, 1, { count: 2 })
      throw new Error('Expected extraction to fail')
    } catch (error) {
      expect(error).toBeInstanceOf(ImageExtractionError)
      expect((error as ImageExtractionError).code).toBe('no-visible-pixels')
    }
  })

  it('synthesizes tonal variations for a solid-color image', () => {
    const color = solid(4, 4, [51, 102, 204, 255])
    const result = extractPaletteFromRgba(color.pixels, color.width, color.height, { count: 5 })

    expect(result.colors).toHaveLength(5)
    expect(new Set(result.colors).size).toBe(5)
    expect(result.colors[0]).toBe('#3366CC')
    expect(result.clusterCount).toBe(1)
    expect(result.synthesizedCount).toBe(4)
    for (const hex of result.colors) expect(hex).toMatch(HEX)
  })

  it('still produces 16 unique colors for solid black, white, gray, and saturated images', () => {
    for (const pixel of [WHITE, GRAY, [0, 0, 0, 255] as Pixel, [255, 200, 0, 255] as Pixel]) {
      const image = solid(3, 3, pixel)
      const result = extractPaletteFromRgba(image.pixels, image.width, image.height, { count: 16 })
      expect(result.colors).toHaveLength(16)
      expect(new Set(result.colors).size).toBe(16)
      expect(result.synthesizedCount).toBeGreaterThanOrEqual(1)
      for (const hex of result.colors) expect(hex).toMatch(HEX)
    }
  })

  it('keeps clusters first and appends variations for two-color images', () => {
    const pixels = toRgba([RED, RED, RED, BLUE, BLUE])
    const result = extractPaletteFromRgba(pixels, 5, 1, { count: 5 })
    expect(result.colors).toHaveLength(5)
    expect(new Set(result.colors).size).toBe(5)
    expect(result.colors.slice(0, 2)).toEqual(['#FF0000', '#0000FF'])
    expect(result.clusterCount).toBe(2)
    expect(result.synthesizedCount).toBe(3)
  })

  it('samples large images with a deterministic stride', () => {
    // 300 x 300 (90k pixels) exceeds the 24k default sample cap, exercising stride > 1.
    const width = 300
    const height = 300
    const pixels = new Uint8ClampedArray(width * height * 4)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = (y * width + x) * 4
        const redSide = x < width / 2
        pixels[index] = redSide ? 255 : 0
        pixels[index + 1] = 0
        pixels[index + 2] = redSide ? 0 : 255
        pixels[index + 3] = 255
      }
    }

    const result = extractPaletteFromRgba(pixels, width, height, { count: 2 })
    expect(new Set(result.colors)).toEqual(new Set(['#FF0000', '#0000FF']))
  })

  it('clamps the count to 1–16 and validates input', () => {
    const pixels = toRgba([RED, GREEN, BLUE])
    expect(extractPaletteFromRgba(pixels, 3, 1, { count: 0 }).colors).toHaveLength(1)
    expect(extractPaletteFromRgba(pixels, 3, 1, { count: -4 }).colors).toHaveLength(1)
    expect(extractPaletteFromRgba(pixels, 3, 1, { count: 99 }).colors).toHaveLength(16)
    expect(extractPaletteFromRgba(pixels, 3, 1, { count: 2.4 }).colors).toHaveLength(2)

    expect(() => extractPaletteFromRgba(pixels, 3, 1, { count: Number.NaN })).toThrow(
      ImageExtractionError,
    )
    expect(() => extractPaletteFromRgba(pixels, 0, 1, { count: 2 })).toThrow(ImageExtractionError)
    expect(() => extractPaletteFromRgba(pixels, 1.5, 1, { count: 2 })).toThrow(ImageExtractionError)
    expect(() => extractPaletteFromRgba(pixels.subarray(0, 4), 3, 1, { count: 2 })).toThrow(
      ImageExtractionError,
    )
  })
})
