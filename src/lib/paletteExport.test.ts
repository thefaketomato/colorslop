import { describe, expect, it } from 'vitest'
import { PALETTE_HISTORY_LIMIT } from '../config'
import type { FavoritePalette } from './favorites'
import {
  DEFAULT_EXPORT_SELECTION,
  EXPORT_FILENAMES,
  PALETTE_CARD_HEIGHT,
  PALETTE_CARD_WIDTH,
  buildPaletteCardSvg,
  createPaletteData,
  formatAllHex,
  formatPaletteCss,
  getExportKind,
  parseExportFile,
  serializePaletteJson,
  serializeSelectedJson,
  type ExportSelection,
  type PaletteData,
} from './paletteExport'
import {
  mergeHistoryEntries,
  parseHistoryJson,
  serializeHistory,
  summarizeHistoryMerge,
  type PaletteHistoryRecord,
} from './paletteHistory'
import { readableInk } from './color'
import type { PaletteSettings } from './harmonies'

const SETTINGS: PaletteSettings = { harmony: 'triadic', mood: 'vivid' }
const PALETTE: PaletteData = {
  colors: ['#FF5733', '#33FF57', '#3357FF'],
  harmony: 'triadic',
  mood: 'vivid',
  anchorIndex: 1,
}

function favorite(index: number, patch: Partial<FavoritePalette> = {}): FavoritePalette {
  return {
    id: `fav-${index}`,
    name: `Favorite ${index}`,
    tags: ['warm'],
    colors: [`#${index.toString(16).padStart(2, '0')}0000`, '#00FF00'],
    harmony: 'triadic',
    mood: 'vivid',
    createdAt: 1000 + index,
    ...patch,
  }
}

function historyEntry(index: number, patch: Partial<PaletteHistoryRecord> = {}): PaletteHistoryRecord {
  return {
    id: `hist-${index}`,
    colors: [`#${index.toString(16).padStart(2, '0')}0000`, '#0000FF'],
    harmony: 'analogous',
    mood: 'soft',
    createdAt: 5000 + index,
    ...patch,
  }
}

const SOURCE = {
  palette: PALETTE,
  favorites: [favorite(1), favorite(2)],
  history: [historyEntry(1), historyEntry(2)],
}

describe('palette export formats', () => {
  it('normalizes current state into export data and includes a valid explicit anchor', () => {
    expect(createPaletteData(['ff5733', '33ff57'], SETTINGS, 1)).toEqual({
      colors: ['#FF5733', '#33FF57'],
      harmony: 'triadic',
      mood: 'vivid',
      anchorIndex: 1,
    })
    expect(createPaletteData(['#FF5733', '#33FF57'], SETTINGS, 5).anchorIndex).toBeNull()
    expect(createPaletteData(['#FF5733', '#33FF57'], SETTINGS, -1).anchorIndex).toBeNull()
  })

  it('serializes standalone palette JSON with pretty formatting and optional 1-based anchor', () => {
    const withAnchor = JSON.parse(serializePaletteJson(PALETTE))
    expect(withAnchor).toEqual({
      version: 1,
      colors: ['#FF5733', '#33FF57', '#3357FF'],
      harmony: 'triadic',
      mood: 'vivid',
      anchor: 2,
    })
    const withoutAnchor = JSON.parse(
      serializePaletteJson({ ...PALETTE, anchorIndex: null }),
    )
    expect(withoutAnchor).not.toHaveProperty('anchor')
    expect(serializePaletteJson(PALETTE)).toContain('\n  "colors"')
  })

  it('formats CSS custom properties, all-hex text, and filenames', () => {
    expect(formatPaletteCss(PALETTE)).toBe(
      [
        '/* Colorslop palette · Triadic · Vivid */',
        ':root {',
        '  --palette-1: #FF5733;',
        '  --palette-2: #33FF57;',
        '  --palette-3: #3357FF;',
        '}',
        '',
      ].join('\n'),
    )
    expect(formatAllHex(PALETTE.colors)).toBe('#FF5733\n#33FF57\n#3357FF')
    expect(formatAllHex(['ff5733'])).toBe('#FF5733')
  })

  it('builds standalone or combined selected JSON exports with only selected sections', () => {
    expect(getExportKind({ palette: false, favorites: false, history: false })).toBe('none')
    expect(getExportKind(DEFAULT_EXPORT_SELECTION)).toBe('palette')
    expect(serializeSelectedJson({ palette: false, favorites: false, history: false }, SOURCE)).toBeNull()

    const paletteOnly = serializeSelectedJson(DEFAULT_EXPORT_SELECTION, SOURCE)
    expect(paletteOnly?.kind).toBe('palette')
    expect(paletteOnly?.filename).toBe(EXPORT_FILENAMES.paletteJson)
    expect(JSON.parse(paletteOnly?.content ?? '{}')).toMatchObject({
      version: 1,
      colors: PALETTE.colors,
      harmony: 'triadic',
      mood: 'vivid',
      anchor: 2,
    })

    const favoritesOnly = serializeSelectedJson(
      { palette: false, favorites: true, history: false },
      SOURCE,
    )
    expect(favoritesOnly?.kind).toBe('favorites')
    expect(favoritesOnly?.filename).toBe(EXPORT_FILENAMES.favorites)
    expect(JSON.parse(favoritesOnly?.content ?? '{}')).toMatchObject({
      version: 1,
      entries: SOURCE.favorites,
    })

    const historyOnly = serializeSelectedJson(
      { palette: false, favorites: false, history: true },
      SOURCE,
    )
    expect(historyOnly?.kind).toBe('history')
    expect(historyOnly?.filename).toBe(EXPORT_FILENAMES.history)
    expect(JSON.parse(historyOnly?.content ?? '{}')).toEqual({
      version: 1,
      entries: SOURCE.history,
    })

    const combined = serializeSelectedJson(
      { palette: true, favorites: true, history: false },
      SOURCE,
    )
    expect(combined?.kind).toBe('backup')
    expect(combined?.filename).toBe(EXPORT_FILENAMES.backup)
    const backup = JSON.parse(combined?.content ?? '{}')
    expect(backup.kind).toBe('colorslop-backup')
    expect(backup.palette).toMatchObject({ colors: PALETTE.colors, anchor: 2 })
    expect(backup.favorites).toEqual({ version: 1, entries: SOURCE.favorites })
    expect(backup).not.toHaveProperty('history')

    const allSelection: ExportSelection = { palette: true, favorites: true, history: true }
    const allBackup = JSON.parse(serializeSelectedJson(allSelection, SOURCE)?.content ?? '{}')
    expect(allBackup).toHaveProperty('palette')
    expect(allBackup).toHaveProperty('favorites')
    expect(allBackup).toHaveProperty('history')
  })
})

describe('palette card SVG', () => {
  it('renders a self-contained card for 2, 5, and 16 colors with readable hex labels', () => {
    for (const count of [2, 5, 16]) {
      const colors = Array.from({ length: count }, (_, index) => {
        const value = Math.round((index + 1) * (255 / count))
        const hex = value.toString(16).padStart(2, '0').toUpperCase()
        return index % 2 === 0 ? `#${hex}0000` : `#00${hex}00`
      })
      const data: PaletteData = { ...PALETTE, colors, anchorIndex: count > 2 ? 1 : null }
      const svg = buildPaletteCardSvg(data)
      expect(svg).toContain(`width="${PALETTE_CARD_WIDTH}" height="${PALETTE_CARD_HEIGHT}"`)
      expect(svg).toContain('Colorslop')
      expect(svg).toContain('Triadic · Vivid')
      expect(svg).toContain('colorslop.com')
      expect(svg).toContain(`${count} colors`)
      for (const hex of colors) {
        expect(svg).toContain(hex)
        expect(svg).toContain(`fill="${readableInk(hex)}"`)
      }
      expect(svg.match(/<rect x=/g)).toHaveLength(count)
      expect(svg.trim().endsWith('</svg>')).toBe(true)
    }
  })
})

describe('parseExportFile validation and detection', () => {
  it('round-trips standalone palette files, including a BOM and anchor', () => {
    const parsed = parseExportFile(`\uFEFF${serializePaletteJson(PALETTE)}`)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.parsed.format).toBe('palette')
    expect(parsed.parsed.sections.palette).toEqual({
      status: 'valid',
      data: PALETTE,
      skipped: 0,
    })
    expect(parseExportFile(serializePaletteJson(PALETTE))).toEqual(parsed)
  })

  it('reports clear validation errors for malformed palette fields', () => {
    const parsePalette = (value: unknown) => {
      const result = parseExportFile(JSON.stringify({ version: 1, ...(value as object) }))
      expect(result.ok).toBe(true)
      if (!result.ok) return null
      return result.parsed.sections.palette
    }
    expect(parsePalette({ colors: ['#FF0000'], harmony: 'auto', mood: 'auto' })).toEqual({
      status: 'invalid',
      error: 'Palette must contain between 2 and 16 colors.',
    })
    expect(parsePalette({ colors: ['#FF0000', 'nope'], harmony: 'auto', mood: 'auto' })).toEqual({
      status: 'invalid',
      error: 'Color 2 (nope) is not a valid hex color.',
    })
    expect(parsePalette({ colors: ['#FF0000', '#00FF00'], harmony: 'triad', mood: 'auto' })).toEqual({
      status: 'invalid',
      error: 'Unknown harmony mode.',
    })
    expect(parsePalette({ colors: ['#FF0000', '#00FF00'], harmony: 'auto', mood: 'pastel' })).toEqual({
      status: 'invalid',
      error: 'Unknown mood.',
    })
    expect(
      parsePalette({ colors: ['#FF0000', '#00FF00'], harmony: 'auto', mood: 'auto', anchor: 3 }),
    ).toEqual({
      status: 'invalid',
      error: 'Anchor must be a whole number from 1 to 2.',
    })
  })

  it('rejects invalid JSON, unsupported versions, and unknown files', () => {
    expect(parseExportFile('{broken')).toEqual({ ok: false, error: 'Invalid JSON file.' })
    expect(parseExportFile('[]')).toEqual({ ok: false, error: 'Unsupported file format.' })
    expect(parseExportFile(JSON.stringify({ version: 2, colors: [] }))).toEqual({
      ok: false,
      error: 'Unsupported file version.',
    })
    expect(parseExportFile(JSON.stringify({ version: 1, foo: true }))).toEqual({
      ok: false,
      error: 'Unsupported file format.',
    })
  })

  it('detects standalone favorites and history files and rejects empty or ambiguous entries', () => {
    const favoritesRaw = JSON.stringify({ version: 1, entries: SOURCE.favorites })
    const parsedFavorites = parseExportFile(favoritesRaw)
    expect(parsedFavorites.ok && parsedFavorites.parsed.format).toBe('favorites')
    if (parsedFavorites.ok) {
      expect(parsedFavorites.parsed.sections.favorites).toEqual({
        status: 'valid',
        data: SOURCE.favorites,
        skipped: 0,
      })
    }

    const historyRaw = serializeHistory(SOURCE.history)
    const parsedHistory = parseExportFile(historyRaw)
    expect(parsedHistory.ok && parsedHistory.parsed.format).toBe('history')
    if (parsedHistory.ok) {
      expect(parsedHistory.parsed.sections.history).toEqual({
        status: 'valid',
        data: SOURCE.history,
        skipped: 0,
      })
    }

    expect(parseExportFile(JSON.stringify({ version: 1, entries: [] }))).toEqual({
      ok: false,
      error: 'The file contains no entries.',
    })
    expect(
      parseExportFile(
        JSON.stringify({
          version: 1,
          entries: [{ ...historyEntry(1), name: 'Has name' }],
        }),
      ).ok,
    ).toBe(true)
    expect(
      parseExportFile(
        JSON.stringify({
          version: 1,
          entries: [SOURCE.favorites[0], historyEntry(2)],
        }),
      ),
    ).toEqual({
      ok: false,
      error: 'Could not determine whether this file contains favorites or history.',
    })
  })

  it('parses only present combined-backup sections and validates each independently', () => {
    const backup = {
      version: 1,
      kind: 'colorslop-backup',
      palette: {
        colors: PALETTE.colors,
        harmony: PALETTE.harmony,
        mood: PALETTE.mood,
        anchor: 2,
      },
      favorites: { version: 1, entries: [SOURCE.favorites[0], { id: 'bad' }] },
      history: { version: 2, entries: [] },
    }
    const parsed = parseExportFile(JSON.stringify(backup))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.parsed.format).toBe('backup')
    expect(parsed.parsed.sections.palette).toEqual({
      status: 'valid',
      data: PALETTE,
      skipped: 0,
    })
    expect(parsed.parsed.sections.favorites).toEqual({
      status: 'valid',
      data: [SOURCE.favorites[0]],
      skipped: 1,
    })
    expect(parsed.parsed.sections.history).toEqual({
      status: 'invalid',
      error: 'Unsupported history file.',
    })

    expect(parseExportFile(JSON.stringify({ version: 1, kind: 'colorslop-backup' }))).toEqual({
      ok: false,
      error: 'No palette, favorites, or history found in that file.',
    })
    expect(
      parseExportFile(JSON.stringify({ version: 2, kind: 'colorslop-backup', palette: {} })),
    ).toEqual({ ok: false, error: 'Unsupported backup version.' })
  })
})

describe('history import/export helpers', () => {
  it('round-trips history JSON and reports skipped invalid entries', () => {
    const raw = serializeHistory(SOURCE.history)
    expect(parseHistoryJson(raw)).toEqual({
      ok: true,
      entries: SOURCE.history,
      skipped: 0,
    })
    expect(parseHistoryJson('{broken')).toEqual({ ok: false, error: 'Invalid JSON file.' })
    expect(parseHistoryJson(JSON.stringify({ version: 2, entries: [] }))).toEqual({
      ok: false,
      error: 'Unsupported history file.',
    })
    const withInvalid = parseHistoryJson(
      JSON.stringify({
        version: 1,
        entries: [...SOURCE.history, { ...historyEntry(9), id: '' }, null],
      }),
    )
    expect(withInvalid).toMatchObject({ ok: true, skipped: 2 })
    if (withInvalid.ok) expect(withInvalid.entries).toEqual(SOURCE.history)
  })

  it('merges newest-first, skipping duplicate ids/content and respecting the cap', () => {
    const existing = [historyEntry(1, { createdAt: 300 })]
    const imported = [
      historyEntry(1, { id: 'hist-1', createdAt: 100 }),
      historyEntry(1, { id: 'new-id', createdAt: 300 }),
      historyEntry(2, { id: 'newer', createdAt: 500 }),
      historyEntry(3, { id: 'older', createdAt: 100 }),
    ]
    const summary = summarizeHistoryMerge(existing, imported)
    expect(summary).toEqual({ added: 2, duplicates: 2 })
    expect(mergeHistoryEntries(existing, imported).map((entry) => entry.id)).toEqual([
      'newer',
      'hist-1',
      'older',
    ])

    const many = Array.from({ length: PALETTE_HISTORY_LIMIT + 5 }, (_, index) =>
      historyEntry(index + 10, { createdAt: index + 1 }),
    )
    const capped = mergeHistoryEntries([], many)
    expect(capped).toHaveLength(PALETTE_HISTORY_LIMIT)
    expect(capped[0].createdAt).toBeGreaterThan(capped[capped.length - 1].createdAt)
  })
})
