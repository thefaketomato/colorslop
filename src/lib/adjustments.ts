import { normalizeHex } from './color'
import { hexToOklch, normalizeHue, oklchToHex, signedAngle } from './oklch'

export interface AdjustmentOffsets {
  /**
   * Hue rotation in degrees (-180…180); wraps around the color wheel. Rotates
   * OKLCH hue at constant OKLCH lightness and gamut-mapped chroma, so HSV
   * saturation/value on the color map can change as hue moves.
   */
  hue: number
  /** Relative OKLCH chroma scale (-100…100); -100 removes all chroma. */
  saturation: number
  /** OKLCH lightness offset (-100…100), mapped to ±1 lightness and clamped to sRGB. */
  brightness: number
  /** Cool (negative) to warm (positive) hue/chroma bias (-100…100). */
  temperature: number
}

export const ZERO_ADJUSTMENTS: AdjustmentOffsets = {
  hue: 0,
  saturation: 0,
  brightness: 0,
  temperature: 0,
}

export const ADJUSTMENT_LIMITS = {
  hue: { min: -180, max: 180 },
  saturation: { min: -100, max: 100 },
  brightness: { min: -100, max: 100 },
  temperature: { min: -100, max: 100 },
} as const

/**
 * Temperature heuristic in OKLCH hue degrees:
 * - Warm (+1) pulls hues toward yellow-orange (70°).
 * - Cool (-1) pulls hues toward blue-cyan (220°).
 * Both directions also gently boost chroma while preserving neutrality at
 * zero chroma. The pull is 45% of the shortest hue distance at full strength
 * and chroma is boosted by up to 25%, then gamut-mapped by `oklchToHex`.
 */
export const TEMPERATURE_TARGETS = {
  warm: 70,
  cool: 220,
} as const
export const TEMPERATURE_HUE_PULL = 0.45
export const TEMPERATURE_CHROMA_BOOST = 0.25

function clamp(value: number, min: number, max: number): number {
  const safe = Number.isFinite(value) ? value : 0
  return Math.min(max, Math.max(min, safe))
}

/** Whether all four controls are at their neutral (exact identity) position. */
export function hasAdjustmentOffsets(offsets: AdjustmentOffsets): boolean {
  return offsets.hue !== 0 || offsets.saturation !== 0 || offsets.brightness !== 0 || offsets.temperature !== 0
}

/**
 * Applies hue, saturation, brightness, and temperature adjustments in OKLCH
 * and gamut-maps the result back to an uppercase six-digit sRGB hex color.
 *
 * Order: hue rotation → saturation scale → temperature hue/chroma bias →
 * brightness offset. All zero offsets are an exact identity transform (the
 * normalized input hex is returned without an OKLCH round-trip).
 */
export function adjustColor(hex: string, offsets: AdjustmentOffsets): string {
  const normalized = normalizeHex(hex)
  if (!normalized) throw new Error(`Invalid hex color: ${hex}`)

  const hueOffset = Number.isFinite(offsets.hue) ? offsets.hue : 0
  const saturation = clamp(
    offsets.saturation,
    ADJUSTMENT_LIMITS.saturation.min,
    ADJUSTMENT_LIMITS.saturation.max,
  )
  const brightness = clamp(
    offsets.brightness,
    ADJUSTMENT_LIMITS.brightness.min,
    ADJUSTMENT_LIMITS.brightness.max,
  )
  const temperature = clamp(
    offsets.temperature,
    ADJUSTMENT_LIMITS.temperature.min,
    ADJUSTMENT_LIMITS.temperature.max,
  )

  if (hueOffset === 0 && saturation === 0 && brightness === 0 && temperature === 0) {
    return normalized
  }

  const base = hexToOklch(normalized)
  let hue = normalizeHue(base.h + hueOffset)
  let chroma = Math.max(0, base.c) * (1 + saturation / 100)
  let lightness = base.l

  if (temperature !== 0) {
    const strength = Math.abs(temperature) / 100
    const target = temperature > 0 ? TEMPERATURE_TARGETS.warm : TEMPERATURE_TARGETS.cool
    const delta = signedAngle(target - hue)
    hue = normalizeHue(hue + delta * TEMPERATURE_HUE_PULL * strength)
    chroma *= 1 + TEMPERATURE_CHROMA_BOOST * strength
  }

  lightness = clamp(lightness + brightness / 100, 0, 1)

  return oklchToHex({ l: lightness, c: Math.max(0, chroma), h: hue })
}

/** Applies the same adjustment to every color in order without mutating input. */
export function adjustPalette(colors: readonly string[], offsets: AdjustmentOffsets): string[] {
  return colors.map((hex) => adjustColor(hex, offsets))
}

/** Adjusts only unlocked swatches; locked swatches are returned unchanged. */
export function adjustSwatches<T extends { hex: string; locked: boolean }>(
  swatches: readonly T[],
  offsets: AdjustmentOffsets,
): T[] {
  return swatches.map((swatch) =>
    swatch.locked ? swatch : { ...swatch, hex: adjustColor(swatch.hex, offsets) },
  )
}

export type SwatchAdjustmentOverrides = Readonly<Record<string, string>>

export function hasAdjustmentOverrides(overrides: SwatchAdjustmentOverrides): boolean {
  return Object.keys(overrides).length > 0
}

/**
 * Resolves an adjustment draft for preview or Apply. Locked swatches always
 * stay unchanged; unlocked swatches use a valid per-swatch manual override
 * when present, otherwise the global adjustment offsets.
 */
export function resolveAdjustedSwatches<
  T extends { id: string; hex: string; locked: boolean },
>(
  swatches: readonly T[],
  offsets: AdjustmentOffsets,
  overrides: SwatchAdjustmentOverrides,
): T[] {
  return swatches.map((swatch) => {
    if (swatch.locked) return swatch
    const rawOverride = overrides[swatch.id]
    const override = rawOverride !== undefined ? normalizeHex(rawOverride) : null
    const hex = override ?? adjustColor(swatch.hex, offsets)
    return hex === swatch.hex ? swatch : { ...swatch, hex }
  })
}
