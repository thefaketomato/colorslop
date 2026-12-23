import { hexToOklch } from './oklch'

/** Below this chroma a color is treated as achromatic and does not anchor hue. */
export const ACHROMATIC_CHROMA = 0.02

export interface HarmonyAnchorSwatch {
  hex: string
  locked: boolean
}

export type HarmonyAnchorSource = 'explicit' | 'lock' | 'random'

export interface ResolvedHarmonyAnchor {
  /** Palette position of the effective anchor, or null when none is available. */
  index: number | null
  /** OKLCH hue in degrees, or null when generation should draw a random hue. */
  hue: number | null
  /** Explicit selection, first chromatic lock fallback, or no locked anchor. */
  source: HarmonyAnchorSource
}

/** Whether an index is an integer within `[0, count)`. */
export function isValidAnchorIndex(value: unknown, count: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < count
  )
}

/** Whether a hex color has enough chroma to define a hue. */
export function isChromaticHex(hex: string): boolean {
  return hexToOklch(hex).c >= ACHROMATIC_CHROMA
}

/**
 * Resolves which swatch anchors the harmony hue:
 * 1. An explicit anchor when it is in range, locked, and chromatic.
 * 2. Otherwise the first locked chromatic swatch.
 * 3. Otherwise no anchor (the generator draws a random hue).
 */
export function resolveHarmonyAnchor(
  swatches: readonly HarmonyAnchorSwatch[],
  anchorIndex: number | null = null,
): ResolvedHarmonyAnchor {
  if (isValidAnchorIndex(anchorIndex, swatches.length)) {
    const candidate = swatches[anchorIndex]
    if (candidate?.locked) {
      const color = hexToOklch(candidate.hex)
      if (color.c >= ACHROMATIC_CHROMA) {
        return { index: anchorIndex, hue: color.h, source: 'explicit' }
      }
    }
  }

  for (let index = 0; index < swatches.length; index += 1) {
    const candidate = swatches[index]
    if (!candidate?.locked) continue
    const color = hexToOklch(candidate.hex)
    if (color.c >= ACHROMATIC_CHROMA) {
      return { index, hue: color.h, source: 'lock' }
    }
  }

  return { index: null, hue: null, source: 'random' }
}
