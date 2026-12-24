import { hexToRgb, rgbToHex } from './color'
import { rgbToOklab, type OklabColor } from './oklch'

export interface ImagePoint {
  /** Normalized horizontal coordinate, 0 (left) to 1 (right). */
  x: number
  /** Normalized vertical coordinate, 0 (top) to 1 (bottom). */
  y: number
}

export interface ImageLocationOptions {
  /** Pixels with alpha below this value are ignored (0–255, default 128). */
  alphaThreshold?: number
  /** Upper bound on pixels sampled for location matching (default 24,000). */
  maxSamples?: number
}

const DEFAULT_ALPHA_THRESHOLD = 128
const DEFAULT_MAX_SAMPLES = 24_000

interface SamplePoint {
  point: ImagePoint
  oklab: OklabColor
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function distanceSquared(first: OklabColor, second: OklabColor): number {
  const dl = first.l - second.l
  const da = first.a - second.a
  const db = first.b - second.b
  return dl * dl + da * da + db * db
}

function validPixelInput(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
): boolean {
  return (
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0 &&
    pixels.length >= width * height * 4
  )
}

function sampleVisiblePixels(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  alphaThreshold: number,
  maxSamples: number,
): SamplePoint[] {
  const totalPixels = width * height
  const stride = Math.max(1, Math.ceil(Math.sqrt(totalPixels / Math.max(1, maxSamples))))
  const offset = stride > 1 ? Math.floor(stride / 2) : 0
  const samples: SamplePoint[] = []

  for (let y = offset; y < height; y += stride) {
    for (let x = offset; x < width; x += stride) {
      const index = (y * width + x) * 4
      if (pixels[index + 3] < alphaThreshold) continue
      samples.push({
        point: { x: (x + 0.5) / width, y: (y + 0.5) / height },
        oklab: rgbToOklab({ r: pixels[index], g: pixels[index + 1], b: pixels[index + 2] }),
      })
    }
  }
  return samples
}

/**
 * Assigns visible pixels to their nearest palette color in OKLab distance and
 * returns one deterministic representative pixel per color as a normalized
 * coordinate. Colors with no uniquely assigned pixels (for example synthesized
 * tonal colors) fall back to the nearest visible pixel overall. Transparent
 * images or invalid buffers return null locations.
 */
export function findColorLocations(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  colors: readonly string[],
  options: ImageLocationOptions = {},
): Array<ImagePoint | null> {
  if (colors.length === 0) return []
  if (!validPixelInput(pixels, width, height)) {
    return colors.map(() => null)
  }
  const alphaThreshold = clamp(
    Math.floor(options.alphaThreshold ?? DEFAULT_ALPHA_THRESHOLD),
    0,
    255,
  )
  const maxSamples = Math.max(
    1,
    Math.floor(
      Number.isFinite(options.maxSamples) ? (options.maxSamples as number) : DEFAULT_MAX_SAMPLES,
    ),
  )
  const samples = sampleVisiblePixels(pixels, width, height, alphaThreshold, maxSamples)
  if (samples.length === 0) return colors.map(() => null)

  const centers = colors.map((hex) => rgbToOklab(hexToRgb(hex)))
  const bestAssigned = centers.map(() => ({ distance: Infinity, point: null as ImagePoint | null }))

  for (const sample of samples) {
    let nearestIndex = 0
    let nearestDistance = distanceSquared(sample.oklab, centers[0])
    for (let index = 1; index < centers.length; index += 1) {
      const distance = distanceSquared(sample.oklab, centers[index])
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestIndex = index
      }
    }
    if (nearestDistance < bestAssigned[nearestIndex].distance) {
      bestAssigned[nearestIndex] = { distance: nearestDistance, point: sample.point }
    }
  }

  return bestAssigned.map((assigned, colorIndex) => {
    if (assigned.point) return { ...assigned.point }
    let nearestPoint = samples[0].point
    let nearestDistance = Infinity
    for (const sample of samples) {
      const distance = distanceSquared(sample.oklab, centers[colorIndex])
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestPoint = sample.point
      }
    }
    return { ...nearestPoint }
  })
}

/**
 * Samples the decoded image pixel at a normalized point. Returns null when the
 * point or buffer is invalid or the pixel is below the alpha threshold.
 */
export function sampleImagePixel(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  point: ImagePoint,
  options: Pick<ImageLocationOptions, 'alphaThreshold'> = {},
): string | null {
  if (!validPixelInput(pixels, width, height)) return null
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
  const alphaThreshold = clamp(
    Math.floor(options.alphaThreshold ?? DEFAULT_ALPHA_THRESHOLD),
    0,
    255,
  )
  const x = clamp(Math.floor(point.x * width), 0, width - 1)
  const y = clamp(Math.floor(point.y * height), 0, height - 1)
  const index = (y * width + x) * 4
  if (pixels[index + 3] < alphaThreshold) return null
  return rgbToHex({ r: pixels[index], g: pixels[index + 1], b: pixels[index + 2] })
}

/** Converts a client pointer position to normalized coordinates inside a rect. */
export function normalizeImagePoint(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
): ImagePoint | null {
  if (
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY) ||
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !(rect.width > 0) ||
    !(rect.height > 0)
  ) {
    return null
  }
  return {
    x: clamp((clientX - rect.left) / rect.width, 0, 1),
    y: clamp((clientY - rect.top) / rect.height, 0, 1),
  }
}
