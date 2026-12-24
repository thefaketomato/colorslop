import { describe, expect, it } from 'vitest'
import {
  IMAGE_VARIATION_COUNT,
  ImageExtractionError,
  buildImageColorVariants,
  createSeededRandom,
  extractPaletteFromRgba,
  getVariantPalette,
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

describe('buildImageColorVariants / getVariantPalette', () => {
  it('builds a dominance-ordered pool and 40 deterministic variant permutations', () => {
    const pixels = toRgba([RED, RED, RED, GREEN, GREEN, BLUE])
    const model = buildImageColorVariants(pixels, 6, 1)

    expect(model.pool.map((entry) => entry.hex)).toEqual(['#FF0000', '#00FF00', '#0000FF'])
    expect(model.variants).toHaveLength(IMAGE_VARIATION_COUNT)
    expect(model.variants[0]).toEqual(['#FF0000', '#00FF00', '#0000FF'])
    for (const variant of model.variants) {
      expect([...variant].sort()).toEqual(['#0000FF', '#00FF00', '#FF0000'])
    }
    expect(new Set(model.variants.map((variant) => variant.join(','))).size).toBeGreaterThan(1)
    expect(buildImageColorVariants(pixels, 6, 1)).toEqual(model)
  })

  it('changes subsets/orders across variations for a multi-color image', () => {
    const palette: Pixel[] = [
      [255, 0, 0],
      [255, 128, 0],
      [255, 255, 0],
      [0, 255, 0],
      [0, 255, 255],
      [0, 0, 255],
      [128, 0, 255],
      [255, 0, 128],
    ]
    const pixels = toRgba(palette)
    const model = buildImageColorVariants(pixels, palette.length, 1)
    expect(model.pool).toHaveLength(8)
    const prefixes = new Set(model.variants.map((variant) => variant.slice(0, 3).join(',')))
    expect(prefixes.size).toBeGreaterThan(1)
    expect(model.variants.some((variant) => variant[0] !== model.pool[0].hex)).toBe(true)
    expect(getVariantPalette(model, 0, 3).colors).toEqual(
      model.pool.slice(0, 3).map((entry) => entry.hex),
    )
    expect(getVariantPalette(model, 1, 3).colors).toEqual(model.variants[1].slice(0, 3))
  })

  it('uses prefixes for growing counts and appends deterministic tonal fill beyond the pool', () => {
    const pixels = toRgba([RED, RED, RED, GREEN, GREEN, BLUE])
    const model = buildImageColorVariants(pixels, 6, 1)

    for (let index = 0; index < model.variants.length; index += 1) {
      const two = getVariantPalette(model, index, 2)
      const four = getVariantPalette(model, index, 4)
      expect(two.colors).toEqual(model.variants[index].slice(0, 2))
      expect(two.synthesizedCount).toBe(0)
      expect(four.colors.slice(0, 3)).toEqual(model.variants[index].slice(0, 3))
      expect(four.colors).toHaveLength(4)
      expect(new Set(four.colors).size).toBe(4)
      expect(four.clusterCount).toBe(3)
      expect(four.synthesizedCount).toBe(1)
    }
  })

  it('reorders a low-color image and synthesizes up to 16 unique colors', () => {
    const pixels = toRgba([RED, RED, GREEN])
    const model = buildImageColorVariants(pixels, 3, 1)
    expect(model.pool.map((entry) => entry.hex)).toEqual(['#FF0000', '#00FF00'])
    expect(model.variants.some((variant) => variant[0] === '#00FF00')).toBe(true)
    for (let count = 1; count <= 16; count += 1) {
      for (const index of [0, 1, 2, 39]) {
        const result = getVariantPalette(model, index, count)
        expect(result.colors).toHaveLength(count)
        expect(new Set(result.colors).size).toBe(count)
        for (const hex of result.colors) expect(hex).toMatch(HEX)
      }
    }

    const solidImage = solid(3, 3, [51, 102, 204, 255])
    const solidModel = buildImageColorVariants(solidImage.pixels, 3, 3)
    expect(solidModel.pool.map((entry) => entry.hex)).toEqual(['#3366CC'])
    expect(solidModel.variants).toHaveLength(IMAGE_VARIATION_COUNT)
    const filled = getVariantPalette(solidModel, 5, 6)
    expect(filled.colors[0]).toBe('#3366CC')
    expect(filled.colors).toHaveLength(6)
    expect(new Set(filled.colors).size).toBe(6)
    expect(filled.synthesizedCount).toBe(5)
    expect(filled.clusterCount).toBe(1)
  })

  it('validates input, ignores transparency, and honors options', () => {
    expect(() => buildImageColorVariants(new Uint8ClampedArray(4), 1, 1)).toThrow(
      ImageExtractionError,
    )
    const transparent = toRgba([
      [255, 0, 0, 0],
      [0, 0, 255, 60],
    ])
    expect(() => buildImageColorVariants(transparent, 2, 1)).toThrow(ImageExtractionError)
    const withThreshold = buildImageColorVariants(transparent, 2, 1, {
      alphaThreshold: 50,
      variantCount: 4,
      poolSize: 2,
    })
    expect(withThreshold.variants).toHaveLength(4)
    expect(withThreshold.pool.map((entry) => entry.hex)).toEqual(['#0000FF'])
    expect(getVariantPalette(withThreshold, 0, 99).colors).toHaveLength(16)
    expect(getVariantPalette(withThreshold, 0, 0).colors).toHaveLength(1)
  })
})
