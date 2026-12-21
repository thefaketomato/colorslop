import { colornames } from '@color-name-list'
import { hexToRgb, normalizeHex } from './color'

export interface NamedColor {
  name: string
  hex: string
}

export type ColorNameLookup = (hex: string) => string

/** Which color-name-list variant was bundled by the current Vite mode. */
export const COLOR_NAME_LIST_VARIANT: 'bestof' | 'full' =
  import.meta.env.VITE_COLOR_NAME_LIST === 'full' ? 'full' : 'bestof'

/** Number of entries in the bundled color-name list. */
export const COLOR_NAME_COUNT = colornames.length

/** Public links shown in the Preferences color-name info bubble. */
export const COLOR_NAME_LIST_FULL_URL =
  'https://unpkg.com/color-name-list@14.86.0/dist/colornames.json'
export const COLOR_NAMES_REPO_URL = 'https://github.com/meodai/color-names'

interface PreparedColor {
  name: string
  r: number
  g: number
  b: number
}

/**
 * Builds a deterministic color-name lookup over the supplied entries.
 * Exact hex matches win; otherwise the nearest entry is found with squared
 * RGB distance (the same basic approach Coolors uses for its embedded list).
 * Invalid entries are skipped.
 */
export function createColorNameLookup(entries: readonly NamedColor[]): ColorNameLookup {
  const exactByHex = new Map<string, string>()
  const validEntries: NamedColor[] = []

  for (const entry of entries) {
    const normalized = normalizeHex(entry.hex)
    const name = entry.name.trim()
    if (!normalized || name === '') continue
    validEntries.push({ name, hex: normalized })
    if (!exactByHex.has(normalized)) exactByHex.set(normalized, name)
  }

  let prepared: PreparedColor[] | null = null
  const cache = new Map<string, string>()

  const getPrepared = (): PreparedColor[] => {
    if (prepared) return prepared
    prepared = validEntries.map((entry) => {
      const rgb = hexToRgb(entry.hex)
      return { name: entry.name, r: rgb.r, g: rgb.g, b: rgb.b }
    })
    return prepared
  }

  return (hex: string): string => {
    const normalized = normalizeHex(hex)
    if (!normalized) throw new Error(`Invalid hex color: ${hex}`)
    const exact = exactByHex.get(normalized)
    if (exact !== undefined) return exact

    const cached = cache.get(normalized)
    if (cached !== undefined) return cached

    if (validEntries.length === 0) {
      throw new Error('No valid color names available')
    }

    const target = hexToRgb(normalized)
    let bestName = validEntries[0].name
    let bestDistance = Number.POSITIVE_INFINITY
    for (const color of getPrepared()) {
      const dr = target.r - color.r
      const dg = target.g - color.g
      const db = target.b - color.b
      const distance = dr * dr + dg * dg + db * db
      if (distance < bestDistance) {
        bestDistance = distance
        bestName = color.name
      }
    }
    cache.set(normalized, bestName)
    return bestName
  }
}

const defaultLookup = createColorNameLookup(colornames)

/** Returns the name of the nearest bundled named color for a valid hex value. */
export function colorNameForHex(hex: string): string {
  return defaultLookup(hex)
}
