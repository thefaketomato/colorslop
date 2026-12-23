import { PALETTE_LIMITS } from '../config'
import { isValidAnchorIndex } from './anchor'
import { normalizeHex, readableInk } from './color'
import {
  serializeFavorites,
  validateFavoritesSnapshot,
  type FavoritePalette,
} from './favorites'
import {
  HARMONY_OPTIONS,
  MOOD_OPTIONS,
  isHarmonyMode,
  isMoodMode,
  type HarmonyMode,
  type MoodMode,
  type PaletteSettings,
} from './harmonies'
import {
  parseHistorySnapshot,
  serializeHistory,
  type PaletteHistoryRecord,
} from './paletteHistory'

export const EXPORT_ENTITIES = ['palette', 'favorites', 'history'] as const
export type ExportEntity = (typeof EXPORT_ENTITIES)[number]

export type ExportSelection = Record<ExportEntity, boolean>

export const DEFAULT_EXPORT_SELECTION: ExportSelection = {
  palette: true,
  favorites: false,
  history: false,
}

export const EXPORT_FILENAMES = {
  paletteJson: 'colorslop-palette.json',
  paletteCss: 'colorslop-palette.css',
  paletteSvg: 'colorslop-palette.svg',
  palettePng: 'colorslop-palette.png',
  favorites: 'colorslop-favorites.json',
  history: 'colorslop-history.json',
  backup: 'colorslop-backup.json',
} as const

export const PALETTE_CARD_WIDTH = 1600
export const PALETTE_CARD_HEIGHT = 1000

/** Palette fields used by export formats and import previews. */
export interface PaletteData {
  colors: string[]
  harmony: HarmonyMode
  mood: MoodMode
  /** Explicit anchor row, 0-based internally (serialized as 1-based `anchor`). */
  anchorIndex: number | null
}

export type ExportKind = 'none' | 'palette' | 'favorites' | 'history' | 'backup'

export function getExportKind(selection: ExportSelection): ExportKind {
  const selected = EXPORT_ENTITIES.filter((entity) => selection[entity])
  if (selected.length === 0) return 'none'
  if (selected.length > 1) return 'backup'
  return selected[0]
}

function harmonyLabel(mode: HarmonyMode): string {
  return HARMONY_OPTIONS.find((option) => option.id === mode)?.label ?? mode
}

function moodLabel(mode: MoodMode): string {
  return MOOD_OPTIONS.find((option) => option.id === mode)?.label ?? mode
}

/** Normalizes current palette state into export data without mutating it. */
export function createPaletteData(
  colors: readonly string[],
  settings: PaletteSettings,
  anchorIndex: number | null = null,
): PaletteData {
  const normalized = colors.map((hex) => normalizeHex(hex) ?? hex.toUpperCase())
  return {
    colors: normalized,
    harmony: settings.harmony,
    mood: settings.mood,
    anchorIndex: isValidAnchorIndex(anchorIndex, normalized.length) ? anchorIndex : null,
  }
}

interface PaletteJsonPayload {
  version: 1
  colors: string[]
  harmony: HarmonyMode
  mood: MoodMode
  anchor?: number
}

function palettePayload(data: PaletteData): PaletteJsonPayload {
  const anchor = isValidAnchorIndex(data.anchorIndex, data.colors.length)
    ? data.anchorIndex + 1
    : undefined
  return {
    version: 1,
    colors: [...data.colors],
    harmony: data.harmony,
    mood: data.mood,
    ...(anchor === undefined ? {} : { anchor }),
  }
}

/** Standalone palette JSON (`{version:1, colors, harmony, mood, anchor?}`). */
export function serializePaletteJson(data: PaletteData): string {
  return JSON.stringify(palettePayload(data), null, 2)
}

/** CSS custom properties for the palette. */
export function formatPaletteCss(data: PaletteData): string {
  const lines = [
    `/* Colorslop palette · ${harmonyLabel(data.harmony)} · ${moodLabel(data.mood)} */`,
    ':root {',
    ...data.colors.map((hex, index) => `  --palette-${index + 1}: ${hex};`),
    '}',
  ]
  return `${lines.join('\n')}\n`
}

/** Copies one uppercase hex per line. */
export function formatAllHex(colors: readonly string[]): string {
  return colors.map((hex) => normalizeHex(hex) ?? hex.toUpperCase()).join('\n')
}

interface BackupSnapshot {
  version: 1
  kind: 'colorslop-backup'
  palette?: PaletteJsonPayload
  favorites?: { version: 1; entries: FavoritePalette[] }
  history?: { version: 1; entries: PaletteHistoryRecord[] }
}

export interface ExportSource {
  palette: PaletteData
  favorites: readonly FavoritePalette[]
  history: readonly PaletteHistoryRecord[]
}

function buildBackupSnapshot(
  selection: ExportSelection,
  source: ExportSource,
): BackupSnapshot | null {
  if (!selection.palette && !selection.favorites && !selection.history) return null
  const snapshot: BackupSnapshot = { version: 1, kind: 'colorslop-backup' }
  if (selection.palette) snapshot.palette = palettePayload(source.palette)
  if (selection.favorites) {
    snapshot.favorites = {
      version: 1,
      entries: source.favorites.slice(),
    }
  }
  if (selection.history) {
    snapshot.history = {
      version: 1,
      entries: source.history.slice(),
    }
  }
  return snapshot
}

export interface SelectedJsonExport {
  kind: Exclude<ExportKind, 'none'>
  filename: string
  content: string
}

/**
 * Serializes the selected JSON export: a standalone palette/favorites/history
 * file for a single entity, or a combined backup bundle for multiple entities.
 */
export function serializeSelectedJson(
  selection: ExportSelection,
  source: ExportSource,
): SelectedJsonExport | null {
  const kind = getExportKind(selection)
  if (kind === 'none') return null
  if (kind === 'palette') {
    return {
      kind,
      filename: EXPORT_FILENAMES.paletteJson,
      content: serializePaletteJson(source.palette),
    }
  }
  if (kind === 'favorites') {
    return {
      kind,
      filename: EXPORT_FILENAMES.favorites,
      content: serializeFavorites(source.favorites),
    }
  }
  if (kind === 'history') {
    return {
      kind,
      filename: EXPORT_FILENAMES.history,
      content: serializeHistory(source.history),
    }
  }
  const backup = buildBackupSnapshot(selection, source)
  return {
    kind: 'backup',
    filename: EXPORT_FILENAMES.backup,
    content: JSON.stringify(backup, null, 2),
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Self-contained 1600×1000 SVG palette card. Uses only system font fallbacks,
 * inline colors, and readable hex labels; safe for direct download or canvas
 * rasterization.
 */
export function buildPaletteCardSvg(data: PaletteData): string {
  const count = data.colors.length
  const marginX = 48
  const areaWidth = PALETTE_CARD_WIDTH - marginX * 2
  const top = 140
  const height = 736
  const gap = count >= 12 ? 6 : count >= 8 ? 8 : 12
  const columnWidth = (areaWidth - gap * (count - 1)) / count
  const radius = count > 10 ? 14 : 24
  const hexFontSize = Math.max(13, Math.min(30, Math.floor(columnWidth * 0.2)))
  const title = `Colorslop palette · ${harmonyLabel(data.harmony)} · ${moodLabel(data.mood)}`

  const swatches = data.colors
    .map((hex, index) => {
      const x = marginX + index * (columnWidth + gap)
      const centerX = x + columnWidth / 2
      const ink = readableInk(hex)
      return [
        `    <rect x="${x.toFixed(2)}" y="${top}" width="${columnWidth.toFixed(2)}" height="${height}" rx="${radius}" fill="${hex}"/>`,
        `    <text x="${centerX.toFixed(2)}" y="${top + height - 32}" text-anchor="middle" fill="${ink}" font-family="'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="${hexFontSize}" font-weight="700" letter-spacing="-0.3">${hex}</text>`,
      ].join('\n')
    })
    .join('\n')

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PALETTE_CARD_WIDTH}" height="${PALETTE_CARD_HEIGHT}" viewBox="0 0 ${PALETTE_CARD_WIDTH} ${PALETTE_CARD_HEIGHT}" role="img" aria-label="${escapeXml(title)}">`,
    `  <title>${escapeXml(title)}</title>`,
    `  <rect width="${PALETTE_CARD_WIDTH}" height="${PALETTE_CARD_HEIGHT}" fill="#0C0C10"/>`,
    `  <g aria-hidden="true">`,
    `    <circle cx="68" cy="57" r="10" fill="#FFBE3D"/>`,
    `    <circle cx="55" cy="73" r="8" fill="#BBA4FA"/>`,
    `    <circle cx="59" cy="88" r="7.5" fill="#FF3D3D"/>`,
    `    <circle cx="76" cy="92" r="10.5" fill="#12B7FF"/>`,
    `  </g>`,
    `  <text x="104" y="84" fill="#FFFFFF" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="36" font-weight="720" letter-spacing="-1.2">Colorslop</text>`,
    `  <text x="${PALETTE_CARD_WIDTH - marginX}" y="80" text-anchor="end" fill="#B8B8C4" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="24" font-weight="600">${escapeXml(harmonyLabel(data.harmony))} · ${escapeXml(moodLabel(data.mood))}</text>`,
    `  <g>`,
    swatches,
    `  </g>`,
    `  <text x="${marginX}" y="946" fill="#747480" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="18" font-weight="500">${count} ${count === 1 ? 'color' : 'colors'} · palette card</text>`,
    `  <text x="${PALETTE_CARD_WIDTH - marginX}" y="946" text-anchor="end" fill="#747480" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="18" font-weight="500">colorslop.com</text>`,
    `</svg>`,
  ].join('\n')
}

type ValidationResult<T> = { ok: true; data: T } | { ok: false; error: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validatePaletteValue(value: unknown): ValidationResult<PaletteData> {
  if (!isRecord(value)) return { ok: false, error: 'Palette data must be an object.' }
  if (!Array.isArray(value.colors)) {
    return { ok: false, error: 'Palette colors must be an array.' }
  }
  const rawColors = value.colors
  if (rawColors.length < PALETTE_LIMITS.min || rawColors.length > PALETTE_LIMITS.max) {
    return {
      ok: false,
      error: `Palette must contain between ${PALETTE_LIMITS.min} and ${PALETTE_LIMITS.max} colors.`,
    }
  }
  const colors: string[] = []
  for (let index = 0; index < rawColors.length; index += 1) {
    const raw = rawColors[index]
    if (typeof raw !== 'string') {
      return { ok: false, error: `Color ${index + 1} must be a hex string.` }
    }
    const normalized = normalizeHex(raw)
    if (!normalized) {
      return { ok: false, error: `Color ${index + 1} (${raw}) is not a valid hex color.` }
    }
    colors.push(normalized)
  }
  if (!isHarmonyMode(value.harmony)) {
    return { ok: false, error: 'Unknown harmony mode.' }
  }
  if (!isMoodMode(value.mood)) {
    return { ok: false, error: 'Unknown mood.' }
  }
  let anchorIndex: number | null = null
  if (value.anchor !== undefined && value.anchor !== null) {
    if (
      typeof value.anchor !== 'number' ||
      !Number.isInteger(value.anchor) ||
      value.anchor < 1 ||
      value.anchor > colors.length
    ) {
      return {
        ok: false,
        error: `Anchor must be a whole number from 1 to ${colors.length}.`,
      }
    }
    anchorIndex = value.anchor - 1
  }
  return {
    ok: true,
    data: {
      colors,
      harmony: value.harmony,
      mood: value.mood,
      anchorIndex,
    },
  }
}

export type ImportSection<T> =
  | { status: 'valid'; data: T; skipped: number }
  | { status: 'invalid'; error: string }

export interface ParsedImportFile {
  format: 'backup' | 'palette' | 'favorites' | 'history'
  sections: {
    palette?: ImportSection<PaletteData>
    favorites?: ImportSection<FavoritePalette[]>
    history?: ImportSection<PaletteHistoryRecord[]>
  }
}

export type ParseExportResult =
  | { ok: true; parsed: ParsedImportFile }
  | { ok: false; error: string }

function validateFavoritesSection(value: unknown): ImportSection<FavoritePalette[]> {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.entries)) {
    return { status: 'invalid', error: 'Unsupported favorites section.' }
  }
  const entries = validateFavoritesSnapshot(value)
  return {
    status: 'valid',
    data: entries,
    skipped: value.entries.length - entries.length,
  }
}

function validateHistorySection(value: unknown): ImportSection<PaletteHistoryRecord[]> {
  const parsed = parseHistorySnapshot(value)
  if (!parsed.ok) return { status: 'invalid', error: parsed.error }
  return { status: 'valid', data: parsed.entries, skipped: parsed.skipped }
}

function hasFavoriteMetadata(entry: unknown): boolean {
  return isRecord(entry) && ('name' in entry || 'tags' in entry)
}

function hasHistoryShape(entry: unknown): boolean {
  return isRecord(entry) && !('name' in entry) && !('tags' in entry)
}

/**
 * Parses a standalone palette/favorites/history file or a combined backup
 * bundle. Returns section-level validation so callers can preview and choose
 * which valid sections to import.
 */
export function parseExportFile(raw: string): ParseExportResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ''))
  } catch {
    return { ok: false, error: 'Invalid JSON file.' }
  }
  if (!isRecord(parsed)) return { ok: false, error: 'Unsupported file format.' }

  if (parsed.kind === 'colorslop-backup') {
    if (parsed.version !== 1) return { ok: false, error: 'Unsupported backup version.' }
    const sections: ParsedImportFile['sections'] = {}
    let present = 0
    if ('palette' in parsed) {
      present += 1
      const result = validatePaletteValue(parsed.palette)
      sections.palette = result.ok
        ? { status: 'valid', data: result.data, skipped: 0 }
        : { status: 'invalid', error: result.error }
    }
    if ('favorites' in parsed) {
      present += 1
      sections.favorites = validateFavoritesSection(parsed.favorites)
    }
    if ('history' in parsed) {
      present += 1
      sections.history = validateHistorySection(parsed.history)
    }
    if (present === 0) {
      return { ok: false, error: 'No palette, favorites, or history found in that file.' }
    }
    return { ok: true, parsed: { format: 'backup', sections } }
  }

  if (parsed.version !== 1) return { ok: false, error: 'Unsupported file version.' }

  if ('colors' in parsed) {
    const result = validatePaletteValue(parsed)
    return {
      ok: true,
      parsed: {
        format: 'palette',
        sections: {
          palette: result.ok
            ? { status: 'valid', data: result.data, skipped: 0 }
            : { status: 'invalid', error: result.error },
        },
      },
    }
  }

  if (Array.isArray(parsed.entries)) {
    if (parsed.entries.length === 0) {
      return { ok: false, error: 'The file contains no entries.' }
    }
    if (parsed.entries.every(hasFavoriteMetadata)) {
      return {
        ok: true,
        parsed: {
          format: 'favorites',
          sections: { favorites: validateFavoritesSection(parsed) },
        },
      }
    }
    if (parsed.entries.every(hasHistoryShape)) {
      return {
        ok: true,
        parsed: {
          format: 'history',
          sections: { history: validateHistorySection(parsed) },
        },
      }
    }
    return {
      ok: false,
      error: 'Could not determine whether this file contains favorites or history.',
    }
  }

  return { ok: false, error: 'Unsupported file format.' }
}
