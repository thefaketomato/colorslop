import {
  ANCHOR_PARAM,
  HARMONY_PARAM,
  MOOD_PARAM,
  PALETTE_LIMITS,
  PALETTE_PARAM,
} from '../config'
import { isValidAnchorIndex } from './anchor'
import {
  DEFAULT_SETTINGS,
  isHarmonyMode,
  isMoodMode,
  type PaletteSettings,
} from './harmonies'

const HEX_TOKEN = /^[0-9a-f]{6}$/i

/** Encodes colors for URLs, e.g. `#FF5733`, `#33FF57` → `FF5733-33FF57`. */
export function serializePalette(colors: string[]): string {
  return colors.map((hex) => hex.replace(/^#/, '').toUpperCase()).join('-')
}

/**
 * Reads a palette from a query string. Returns normalized colors, or null if
 * the parameter is missing, malformed, or outside the supported color count.
 */
export function parsePaletteParams(search: string): string[] | null {
  const raw = new URLSearchParams(search).get(PALETTE_PARAM)
  if (!raw) return null

  const tokens = raw.split('-')
  if (tokens.length < PALETTE_LIMITS.min || tokens.length > PALETTE_LIMITS.max) {
    return null
  }
  if (!tokens.every((token) => HEX_TOKEN.test(token))) {
    return null
  }
  return tokens.map((token) => `#${token.toUpperCase()}`)
}

/** Reads harmony/mood parameters; missing or invalid values become `auto`. */
export function parseSettingsParams(search: string): PaletteSettings {
  const params = new URLSearchParams(search)
  const harmony = params.get(HARMONY_PARAM)
  const mood = params.get(MOOD_PARAM)
  return {
    harmony: isHarmonyMode(harmony) ? harmony : DEFAULT_SETTINGS.harmony,
    mood: isMoodMode(mood) ? mood : DEFAULT_SETTINGS.mood,
  }
}

/** Reads the 1-based anchor position; missing or invalid values become null (Automatic). */
export function parseAnchorParam(search: string, colorCount: number): number | null {
  const raw = new URLSearchParams(search).get(ANCHOR_PARAM)
  if (!raw || !/^[1-9]\d*$/.test(raw)) return null
  const index = Number(raw) - 1
  return isValidAnchorIndex(index, colorCount) ? index : null
}

/**
 * Returns `href` with the palette, non-auto settings, and explicit anchor set,
 * preserving other params and the hash. Auto values and Automatic anchors are
 * omitted to keep links clean.
 */
export function buildPaletteUrl(
  href: string,
  colors: string[],
  settings: PaletteSettings = DEFAULT_SETTINGS,
  anchorIndex: number | null = null,
): string {
  const url = new URL(href)
  url.searchParams.set(PALETTE_PARAM, serializePalette(colors))

  if (settings.harmony === 'auto') {
    url.searchParams.delete(HARMONY_PARAM)
  } else {
    url.searchParams.set(HARMONY_PARAM, settings.harmony)
  }

  if (settings.mood === 'auto') {
    url.searchParams.delete(MOOD_PARAM)
  } else {
    url.searchParams.set(MOOD_PARAM, settings.mood)
  }

  if (isValidAnchorIndex(anchorIndex, colors.length)) {
    url.searchParams.set(ANCHOR_PARAM, String(anchorIndex + 1))
  } else {
    url.searchParams.delete(ANCHOR_PARAM)
  }

  return url.toString()
}

/** Keeps the address bar shareable without adding entries to browser history. */
export function syncPaletteToUrl(
  colors: string[],
  settings: PaletteSettings = DEFAULT_SETTINGS,
  anchorIndex: number | null = null,
  location: Pick<Location, 'href'> = window.location,
  history: Pick<History, 'state' | 'replaceState'> = window.history,
): void {
  try {
    const next = buildPaletteUrl(location.href, colors, settings, anchorIndex)
    if (next !== location.href) {
      history.replaceState(history.state, '', next)
    }
  } catch {
    // URL syncing is best-effort; the palette still works if the browser blocks it.
  }
}
