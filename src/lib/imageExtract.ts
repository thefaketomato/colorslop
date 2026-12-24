import { PALETTE_LIMITS } from '../config'
import {
  chromaFraction,
  chromaFromFraction,
  hexToOklch,
  normalizeHue,
  oklabToHex,
  oklchToHex,
  rgbToOklab,
  type OklabColor,
  type OklchColor,
} from './oklch'

export type RandomSource = () => number

export type ImageExtractionErrorCode = 'invalid-input' | 'no-visible-pixels'

export class ImageExtractionError extends Error {
  readonly code: ImageExtractionErrorCode

  constructor(code: ImageExtractionErrorCode, message: string) {
    super(message)
    this.name = 'ImageExtractionError'
    this.code = code
  }
}

export interface ExtractPaletteOptions {
  /** Number of colors to produce. Clamped to 1–16. */
  count: number
  /** Injectable RNG; defaults to a fixed-seed deterministic generator. */
  random?: RandomSource
  /** Pixels with alpha below this value are ignored (0–255, default 128). */
  alphaThreshold?: number
  /** Upper bound on sampled pixels (default 24,000). */
  maxSamples?: number
}

export interface ExtractedPalette {
  /** Exactly `count` uppercase hex colors: clusters by dominance, then tonal variants. */
  colors: string[]
  /** How many colors were synthesized to fill out limited-color images. */
  synthesizedCount: number
  /** Distinct clusters found before tonal variation was added. */
  clusterCount: number
}

/** Number of variation positions exposed by the image picker slider. */
export const IMAGE_VARIATION_COUNT = 40
/** Maximum number of distinct image colors kept in the variant pool. */
export const IMAGE_COLOR_POOL_SIZE = 20
const VARIATION_WEIGHT_EXPONENT = 0.5
const VARIATION_SEED_STEP = 0x9e3779b1

export interface ImageColorPoolEntry {
  hex: string
  weight: number
}

export interface ImageColorVariants {
  /** Distinct image colors sorted by dominance (used for tonal fallback). */
  pool: ImageColorPoolEntry[]
  /** Full color orderings per variation; variation 0 is dominance order. */
  variants: string[][]
}

export interface BuildImageVariantsOptions {
  /** Maximum distinct colors in the pool (default 20). */
  poolSize?: number
  /** Number of variation sequences to precompute (default 40). */
  variantCount?: number
  /** Pixels with alpha below this value are ignored (0–255, default 128). */
  alphaThreshold?: number
  /** Upper bound on sampled pixels for clustering (default 24,000). */
  maxSamples?: number
  /** Injectable RNG for the pool extraction; defaults to the deterministic seed. */
  random?: RandomSource
}

export interface ImageVariantPalette {
  colors: string[]
  synthesizedCount: number
  clusterCount: number
}

interface WeightedSample extends OklabColor {
  weight: number
}

interface Cluster {
  centroid: OklabColor
  weight: number
}

const DEFAULT_SEED = 0x51f15e
const DEFAULT_ALPHA_THRESHOLD = 128
const DEFAULT_MAX_SAMPLES = 24_000
const MAX_KMEANS_ITERATIONS = 20
const EPSILON = 1e-15

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const PRIMARY_VARIANTS: ReadonlyArray<readonly [number, number, number]> = [
  [0.14, 0.85, 0],
  [-0.14, 0.85, 0],
  [0.24, 0.65, 0],
  [-0.22, 0.7, 0],
  [0.08, 1, 0],
  [-0.08, 1, 0],
  [0.32, 0.45, 0],
  [-0.3, 0.5, 0],
  [0.18, 0.55, 3],
  [-0.18, 0.55, -3],
  [0.05, 0.55, 0],
  [-0.05, 0.55, 0],
  [0.28, 0.9, 3],
  [-0.26, 0.9, -3],
  [0, 0.4, 0],
]

const LIGHTNESS_LEVELS: readonly number[] = [
  0.94, 0.9, 0.86, 0.82, 0.78, 0.74, 0.7, 0.66, 0.62, 0.58, 0.54, 0.5, 0.46, 0.42, 0.38, 0.34, 0.3,
  0.26, 0.22, 0.18,
]
const CHROMA_SCALES: readonly number[] = [1, 0.8, 0.6, 0.45, 0.3, 0.18]
const HUE_SHIFTS: readonly number[] = [0, 3, -3, 6, -6]

/** Small, fast deterministic PRNG (mulberry32) used when no RNG is injected. */
export function createSeededRandom(seed = DEFAULT_SEED): RandomSource {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function distanceSquared(first: OklabColor, second: OklabColor): number {
  const dl = first.l - second.l
  const da = first.a - second.a
  const db = first.b - second.b
  return dl * dl + da * da + db * db
}

function samplePixels(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  alphaThreshold: number,
  maxSamples: number,
): WeightedSample[] {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new ImageExtractionError('invalid-input', 'Image dimensions must be positive integers.')
  }
  if (pixels.length < width * height * 4) {
    throw new ImageExtractionError('invalid-input', 'Pixel buffer is smaller than the image dimensions.')
  }

  const totalPixels = width * height
  const stride = Math.max(1, Math.ceil(Math.sqrt(totalPixels / maxSamples)))
  const offset = stride > 1 ? Math.floor(stride / 2) : 0
  const samples: WeightedSample[] = []

  for (let y = offset; y < height; y += stride) {
    for (let x = offset; x < width; x += stride) {
      const index = (y * width + x) * 4
      const alpha = pixels[index + 3]
      if (alpha < alphaThreshold) continue
      const oklab = rgbToOklab({ r: pixels[index], g: pixels[index + 1], b: pixels[index + 2] })
      samples.push({ ...oklab, weight: alpha / 255 })
    }
  }

  return samples
}

function pickWeightedIndex(weights: readonly number[], random: RandomSource): number {
  let total = 0
  for (const weight of weights) total += weight
  if (total <= EPSILON) return 0

  let roll = random() * total
  for (let index = 0; index < weights.length; index += 1) {
    roll -= weights[index]
    if (roll <= 0) return index
  }
  return weights.length - 1
}

/** k-means++ initialization in OKLab; stops early if fewer than k distinct points exist. */
function initializeCenters(samples: readonly WeightedSample[], count: number, random: RandomSource): OklabColor[] {
  const n = samples.length
  const firstIndex = pickWeightedIndex(
    samples.map((sample) => sample.weight),
    random,
  )
  const centers: OklabColor[] = [
    { l: samples[firstIndex].l, a: samples[firstIndex].a, b: samples[firstIndex].b },
  ]
  const nearestDistances = new Float64Array(n)
  for (let index = 0; index < n; index += 1) {
    nearestDistances[index] = distanceSquared(samples[index], centers[0])
  }

  while (centers.length < count) {
    const weights = new Array<number>(n)
    let total = 0
    for (let index = 0; index < n; index += 1) {
      const weight = samples[index].weight * nearestDistances[index]
      weights[index] = weight
      total += weight
    }
    if (total <= EPSILON) break

    let roll = random() * total
    let chosen = n - 1
    for (let index = 0; index < n; index += 1) {
      roll -= weights[index]
      if (roll <= 0) {
        chosen = index
        break
      }
    }

    const center = { l: samples[chosen].l, a: samples[chosen].a, b: samples[chosen].b }
    centers.push(center)
    for (let index = 0; index < n; index += 1) {
      nearestDistances[index] = Math.min(nearestDistances[index], distanceSquared(samples[index], center))
    }
  }

  return centers
}

function nearestCenterIndex(sample: OklabColor, centers: readonly OklabColor[]): number {
  let bestIndex = 0
  let bestDistance = distanceSquared(sample, centers[0])
  for (let index = 1; index < centers.length; index += 1) {
    const distance = distanceSquared(sample, centers[index])
    if (distance < bestDistance) {
      bestDistance = distance
      bestIndex = index
    }
  }
  return bestIndex
}

function runKMeans(
  samples: readonly WeightedSample[],
  requestedCount: number,
  random: RandomSource,
): Cluster[] {
  let centers = initializeCenters(samples, requestedCount, random)
  const assignments = new Int32Array(samples.length).fill(-1)

  for (let iteration = 0; iteration < MAX_KMEANS_ITERATIONS; iteration += 1) {
    const sums = centers.map(() => ({ l: 0, a: 0, b: 0, weight: 0 }))
    let changed = false

    for (let index = 0; index < samples.length; index += 1) {
      const sample = samples[index]
      const nearest = nearestCenterIndex(sample, centers)
      if (assignments[index] !== nearest) {
        assignments[index] = nearest
        changed = true
      }
      const sum = sums[nearest]
      sum.l += sample.l * sample.weight
      sum.a += sample.a * sample.weight
      sum.b += sample.b * sample.weight
      sum.weight += sample.weight
    }

    const nextCenters: OklabColor[] = []
    for (const sum of sums) {
      if (sum.weight > 0) {
        nextCenters.push({
          l: sum.l / sum.weight,
          a: sum.a / sum.weight,
          b: sum.b / sum.weight,
        })
      }
    }
    if (nextCenters.length === 0) break
    centers = nextCenters
    if (!changed) break
  }

  // Compute final population weights against the converged centers.
  const weights = centers.map(() => 0)
  for (const sample of samples) {
    weights[nearestCenterIndex(sample, centers)] += sample.weight
  }

  return centers
    .map((centroid, index) => ({ centroid, weight: weights[index] }))
    .filter((cluster) => cluster.weight > 0)
}

function sortByDominance<T extends { weight: number }>(items: readonly T[]): T[] {
  return [...items].sort((first, second) => second.weight - first.weight)
}

function oklchVariant(
  base: OklchColor,
  baseFraction: number,
  lightness: number,
  chromaScale: number,
  hueShift: number,
): string {
  const hue = normalizeHue(base.h + hueShift)
  const fraction = clamp(baseFraction * chromaScale, 0, 1)
  const chroma = chromaFromFraction(lightness, hue, fraction)
  return oklchToHex({ l: lightness, c: chroma, h: hue })
}

/** Adds deterministic tint/shade-like variations until `needed` unique colors exist. */
function synthesizeTonalVariants(
  clusters: readonly { hex: string; weight: number }[],
  needed: number,
): string[] {
  const used = new Set(clusters.map((cluster) => cluster.hex))
  const bases = clusters.map((cluster) => {
    const color = hexToOklch(cluster.hex)
    return { color, fraction: chromaFraction(color) }
  })
  const added: string[] = []

  const add = (hex: string) => {
    if (used.has(hex)) return false
    used.add(hex)
    added.push(hex)
    return true
  }

  // First try noticeable light/dark/chroma variations around each dominant color.
  for (const [deltaLightness, chromaScale, hueShift] of PRIMARY_VARIANTS) {
    for (const base of bases) {
      if (added.length >= needed) return added
      const lightness = clamp(base.color.l + deltaLightness, 0.14, 0.96)
      add(oklchVariant(base.color, base.fraction, lightness, chromaScale, hueShift))
    }
  }

  // Fallback grid guarantees enough unique colors even for pure black/white/gray images.
  for (const lightness of LIGHTNESS_LEVELS) {
    for (const chromaScale of CHROMA_SCALES) {
      for (const hueShift of HUE_SHIFTS) {
        for (const base of bases) {
          if (added.length >= needed) return added
          const fraction = clamp(base.fraction * chromaScale, 0, 1)
          const hue = normalizeHue(base.color.h + hueShift)
          add(
            oklchToHex({
              l: lightness,
              c: chromaFromFraction(lightness, hue, fraction),
              h: hue,
            }),
          )
        }
      }
    }
  }

  return added
}

/**
 * Extracts a fixed pool of up to 20 distinct image colors in OKLab and
 * precomputes deterministic variation sequences. Variation 0 is dominance
 * ordered; the remaining variations are seeded weighted shuffles so they can
 * choose different subsets and orders while still favoring prevalent colors.
 */
export function buildImageColorVariants(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  options: BuildImageVariantsOptions = {},
): ImageColorVariants {
  const poolSize = clamp(
    Math.floor(Number.isFinite(options.poolSize) ? (options.poolSize as number) : IMAGE_COLOR_POOL_SIZE),
    1,
    32,
  )
  const variantCount = clamp(
    Math.floor(
      Number.isFinite(options.variantCount)
        ? (options.variantCount as number)
        : IMAGE_VARIATION_COUNT,
    ),
    1,
    100,
  )
  const alphaThreshold = clamp(
    Math.floor(options.alphaThreshold ?? DEFAULT_ALPHA_THRESHOLD),
    0,
    255,
  )
  const maxSamples = Math.max(
    1,
    Math.floor(Number.isFinite(options.maxSamples) ? (options.maxSamples as number) : DEFAULT_MAX_SAMPLES),
  )
  const samples = samplePixels(pixels, width, height, alphaThreshold, maxSamples)
  if (samples.length === 0) {
    throw new ImageExtractionError('no-visible-pixels', 'This image has no visible pixels.')
  }

  const random = options.random ?? createSeededRandom()
  const clusters = runKMeans(samples, poolSize, random)
  const byHex = new Map<string, { hex: string; weight: number }>()
  for (const cluster of clusters) {
    const hex = oklabToHex(cluster.centroid)
    const existing = byHex.get(hex)
    if (existing) existing.weight += cluster.weight
    else byHex.set(hex, { hex, weight: cluster.weight })
  }
  const pool = sortByDominance(Array.from(byHex.values())).slice(0, poolSize)
  const variants: string[][] = [pool.map((entry) => entry.hex)]

  for (let variation = 1; variation < variantCount; variation += 1) {
    const variantRandom = createSeededRandom(
      (DEFAULT_SEED + variation * VARIATION_SEED_STEP) >>> 0,
    )
    const remaining = pool.map((entry) => ({ ...entry }))
    const order: string[] = []
    while (remaining.length > 0) {
      const weights = remaining.map((entry) =>
        Math.pow(Math.max(entry.weight, EPSILON), VARIATION_WEIGHT_EXPONENT),
      )
      const pickedIndex = pickWeightedIndex(weights, variantRandom)
      const [picked] = remaining.splice(pickedIndex, 1)
      order.push(picked.hex)
    }
    variants.push(order)
  }

  return { pool, variants }
}

/**
 * Returns the prefix of a variation sequence needed for `count` image colors.
 * When the image has fewer pool colors than requested, deterministic OKLCH
 * tonal variations are appended after the image-derived colors.
 */
export function getVariantPalette(
  model: ImageColorVariants,
  variationIndex: number,
  count: number,
): ImageVariantPalette {
  if (!model.variants.length) {
    return { colors: [], synthesizedCount: 0, clusterCount: 0 }
  }
  const requested = clamp(
    Math.round(Number.isFinite(count) ? count : 1),
    1,
    PALETTE_LIMITS.max,
  )
  const safeIndex = clamp(
    Math.floor(Number.isFinite(variationIndex) ? variationIndex : 0),
    0,
    model.variants.length - 1,
  )
  const sequence = model.variants[safeIndex] ?? []
  const actualCount = Math.min(requested, sequence.length)
  const colors = sequence.slice(0, actualCount)
  const needed = requested - actualCount
  if (needed <= 0) {
    return { colors, synthesizedCount: 0, clusterCount: actualCount }
  }
  const synthesized = synthesizeTonalVariants(model.pool, needed)
  const finalColors = [...colors, ...synthesized].slice(0, requested)
  return {
    colors: finalColors,
    synthesizedCount: finalColors.length - actualCount,
    clusterCount: actualCount,
  }
}

/**
 * Extracts a palette of `count` colors from RGBA pixel data using k-means++ in
 * OKLab. Pixels with alpha below the threshold are ignored. If the image has
 * fewer distinct colors than requested, deterministic OKLCH tonal variations
 * are appended so the result always has exactly `count` unique hex colors.
 *
 * Pure and deterministic for a given pixel buffer and RNG; no DOM access.
 */
export function extractPaletteFromRgba(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  options: ExtractPaletteOptions,
): ExtractedPalette {
  if (!options || !Number.isFinite(options.count)) {
    throw new ImageExtractionError('invalid-input', 'A finite color count is required.')
  }
  const count = clamp(Math.round(options.count), 1, PALETTE_LIMITS.max)
  const alphaThreshold = clamp(
    Math.floor(options.alphaThreshold ?? DEFAULT_ALPHA_THRESHOLD),
    0,
    255,
  )
  const maxSamples = Math.max(1, Math.floor(options.maxSamples ?? DEFAULT_MAX_SAMPLES))

  const samples = samplePixels(pixels, width, height, alphaThreshold, maxSamples)
  if (samples.length === 0) {
    throw new ImageExtractionError('no-visible-pixels', 'This image has no visible pixels.')
  }

  const random = options.random ?? createSeededRandom()
  const clusters = sortByDominance(runKMeans(samples, count, random))

  // Merge clusters whose mapped hex values collide (e.g. rounding differences).
  const byHex = new Map<string, { hex: string; weight: number }>()
  for (const cluster of clusters) {
    const hex = oklabToHex(cluster.centroid)
    const existing = byHex.get(hex)
    if (existing) {
      existing.weight += cluster.weight
    } else {
      byHex.set(hex, { hex, weight: cluster.weight })
    }
  }
  const clusterHexes = sortByDominance(
    Array.from(byHex.values()).map((entry) => ({ hex: entry.hex, weight: entry.weight })),
  ).map((entry) => entry.hex)

  const kept = clusterHexes.slice(0, count)
  let variants: string[] = []
  if (kept.length < count) {
    const dominantClusters = sortByDominance(
      Array.from(byHex.values()).map((entry) => ({ hex: entry.hex, weight: entry.weight })),
    )
    variants = synthesizeTonalVariants(dominantClusters, count - kept.length)
  }

  const colors = [...kept, ...variants].slice(0, count)
  return {
    colors,
    synthesizedCount: variants.length,
    clusterCount: kept.length,
  }
}
