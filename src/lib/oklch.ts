import { converter } from 'culori'
import { normalizeHex, rgbToHex, type Rgb } from './color'

export interface OklchColor {
  /** Perceptual lightness, 0–1. */
  l: number
  /** Chroma (colorfulness). */
  c: number
  /** Hue angle in degrees, normalized to [0, 360). */
  h: number
}

export interface OklabColor {
  l: number
  a: number
  b: number
}

const toOklch = converter('oklch')
const toOklab = converter('oklab')
const toRgb = converter('rgb')
const MAX_SEARCH_CHROMA = 0.5
const MAX_CHROMA_ITERATIONS = 18
/** Absorbs floating-point noise at sRGB cube edges (e.g. blue's r = -9e-15). */
const RGB_GAMUT_EPSILON = 1e-6

function rgbWithinGamut(r: number, g: number, b: number): boolean {
  return (
    r >= -RGB_GAMUT_EPSILON &&
    r <= 1 + RGB_GAMUT_EPSILON &&
    g >= -RGB_GAMUT_EPSILON &&
    g <= 1 + RGB_GAMUT_EPSILON &&
    b >= -RGB_GAMUT_EPSILON &&
    b <= 1 + RGB_GAMUT_EPSILON
  )
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Wraps any hue angle into [0, 360). */
export function normalizeHue(hue: number): number {
  const normalized = hue % 360
  return normalized < 0 ? normalized + 360 : normalized
}

/** Maps a hue difference into the signed range [-180, 180). */
export function signedAngle(degrees: number): number {
  const normalized = normalizeHue(degrees)
  return normalized >= 180 ? normalized - 360 : normalized
}

/** Shortest angular distance between two hue angles, in degrees (0–180). */
export function hueDistance(first: number, second: number): number {
  const difference = Math.abs(normalizeHue(first) - normalizeHue(second))
  return Math.min(difference, 360 - difference)
}

/** Parses any supported hex input into OKLCH. Achromatic colors get hue 0. */
export function hexToOklch(hex: string): OklchColor {
  const normalized = normalizeHex(hex)
  if (!normalized) {
    throw new Error(`Invalid hex color: ${hex}`)
  }
  const converted = toOklch(normalized)
  if (!converted) {
    throw new Error(`Unable to convert color: ${hex}`)
  }
  return {
    l: clamp(converted.l, 0, 1),
    c: Math.max(0, converted.c),
    h: converted.h === undefined || Number.isNaN(converted.h) ? 0 : normalizeHue(converted.h),
  }
}

/** Converts 8-bit sRGB channels into OKLab. */
export function rgbToOklab(rgb: Rgb): OklabColor {
  const converted = toOklab({
    mode: 'rgb',
    r: clamp(rgb.r, 0, 255) / 255,
    g: clamp(rgb.g, 0, 255) / 255,
    b: clamp(rgb.b, 0, 255) / 255,
  })
  return { l: converted.l, a: converted.a, b: converted.b }
}

/** Converts OKLab into OKLCH; achromatic colors get hue 0. */
export function oklabToOklch(color: OklabColor): OklchColor {
  const c = Math.hypot(color.a, color.b)
  const h = c < 1e-7 ? 0 : normalizeHue((Math.atan2(color.b, color.a) * 180) / Math.PI)
  return { l: clamp(color.l, 0, 1), c, h }
}

/** Converts a rectangular OKLab point directly to hex via OKLCH gamut mapping. */
export function oklabToHex(color: OklabColor): string {
  return oklchToHex(oklabToOklch(color))
}

function oklchWithinGamut(l: number, c: number, h: number): boolean {
  const rgb = toRgb({ mode: 'oklch', l, c, h })
  return rgbWithinGamut(rgb.r, rgb.g, rgb.b)
}

/** Whether an OKLCH color can be shown in sRGB without leaving the gamut. */
export function isInSrgbGamut(color: OklchColor): boolean {
  if (color.l < 0 || color.l > 1 || color.c < 0) return false
  return oklchWithinGamut(color.l, color.c, normalizeHue(color.h))
}

/**
 * Largest chroma that still fits in sRGB for a fixed lightness and hue.
 * Found with a bisection search, so lightness and hue stay untouched.
 */
export function maxChroma(lightness: number, hue: number): number {
  const l = clamp(lightness, 0, 1)
  if (l <= 0.0001 || l >= 0.9999) return 0

  const h = normalizeHue(hue)
  if (oklchWithinGamut(l, MAX_SEARCH_CHROMA, h)) return MAX_SEARCH_CHROMA

  let low = 0
  let high = MAX_SEARCH_CHROMA
  for (let step = 0; step < MAX_CHROMA_ITERATIONS; step += 1) {
    const mid = (low + high) / 2
    if (oklchWithinGamut(l, mid, h)) {
      low = mid
    } else {
      high = mid
    }
  }
  return low
}

/**
 * Gamut-maps an OKLCH color by reducing chroma at constant lightness and hue
 * (never by clipping RGB channels, which would shift the hue).
 */
export function gamutMapOklch(color: OklchColor): OklchColor {
  const l = clamp(color.l, 0, 1)
  const h = normalizeHue(color.h)
  const c = Math.max(0, color.c)
  if (isInSrgbGamut({ l, c, h })) {
    return { l, c, h }
  }
  return { l, c: Math.min(c, maxChroma(l, h)), h }
}

/** Converts OKLCH to an uppercase six-digit sRGB hex color. */
export function oklchToHex(color: OklchColor): string {
  const mapped = gamutMapOklch(color)
  const rgb = toRgb({ mode: 'oklch', l: mapped.l, c: mapped.c, h: mapped.h })
  return rgbToHex({
    r: rgb.r * 255,
    g: rgb.g * 255,
    b: rgb.b * 255,
  })
}

/**
 * Converts a chroma fraction (0–1 of the gamut ceiling) into an absolute
 * OKLCH chroma for a lightness/hue pair. This keeps saturation comparable
 * across hues, whose sRGB ceilings differ substantially.
 */
export function chromaFromFraction(lightness: number, hue: number, fraction: number): number {
  return maxChroma(lightness, hue) * clamp(fraction, 0, 1)
}

/** Chroma of a color expressed as a fraction of its gamut ceiling. */
export function chromaFraction(color: OklchColor): number {
  const ceiling = maxChroma(color.l, color.h)
  if (ceiling <= 1e-6) return 0
  return clamp(color.c / ceiling, 0, 1)
}

/** Euclidean distance in OKLab (ΔE_OK); ~0.02 is a just-noticeable difference. */
export function deltaEOK(first: OklchColor, second: OklchColor): number {
  const a = toOklab({ mode: 'oklch', l: first.l, c: first.c, h: first.h })
  const b = toOklab({ mode: 'oklch', l: second.l, c: second.c, h: second.h })
  return Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b)
}

/** Perceptual distance between two hex colors in OKLab. */
export function deltaEHex(first: string, second: string): number {
  return deltaEOK(hexToOklch(first), hexToOklch(second))
}
