import { contrastRatio, normalizeHex, readableInk } from './color'
import { hexToOklch, oklchToHex } from './oklch'

/**
 * Tonal scale steps, ordered from lightest tint (50) to darkest shade (900).
 * These are display labels rather than persisted values.
 */
export const RAMP_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const

export type RampStep = (typeof RAMP_STEPS)[number]

/**
 * OKLCH lightness target for each step. Keeping the targets fixed across base
 * colors makes ramps comparable while gamut mapping adjusts chroma as needed.
 */
export const RAMP_TARGET_LIGHTNESS: Record<RampStep, number> = {
  50: 0.97,
  100: 0.93,
  200: 0.86,
  300: 0.78,
  400: 0.69,
  500: 0.59,
  600: 0.5,
  700: 0.41,
  800: 0.32,
  900: 0.23,
}

export interface RampColor {
  step: RampStep
  hex: string
  /** Legible ink for labels drawn on top of `hex`. */
  ink: string
  /** WCAG contrast ratio of `ink` against `hex`. */
  inkContrast: number
}

/**
 * Expands a hex color into a 50–900 tonal ramp in OKLCH. Hue and base chroma
 * are kept while lightness moves to fixed targets; out-of-gamut steps reduce
 * chroma at constant lightness and hue via the shared sRGB gamut mapping.
 */
export function buildRamp(hex: string): RampColor[] {
  const normalized = normalizeHex(hex)
  if (!normalized) {
    throw new Error(`Invalid hex color: ${hex}`)
  }
  const base = hexToOklch(normalized)

  return RAMP_STEPS.map((step) => {
    const stepHex = oklchToHex({
      l: RAMP_TARGET_LIGHTNESS[step],
      c: base.c,
      h: base.h,
    })
    const ink = readableInk(stepHex)
    return {
      step,
      hex: stepHex,
      ink,
      inkContrast: contrastRatio(stepHex, ink),
    }
  })
}

/** Formats a ramp as copyable step/hex lines (e.g. `50: #F7F3FF`). */
export function formatRampText(colors: readonly RampColor[]): string {
  return colors.map(({ step, hex }) => `${step}: ${hex}`).join('\n')
}
