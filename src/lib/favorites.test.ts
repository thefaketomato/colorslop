import { describe, expect, it, vi } from 'vitest'
import { FAVORITES_LIMIT, FAVORITES_STORAGE_KEY, LEGACY_FAVORITES_STORAGE_KEY } from '../config'
import {
  deleteFavoriteEntry,
  favoriteMatchesPalette,
  filterFavoriteEntries,
  mergeFavoriteEntries,
  normalizeFavoriteName,
  normalizeFavoriteTags,
  parseFavoritesJson,
  readStoredFavorites,
  saveFavoriteEntry,
  saveStoredFavorites,
  serializeFavorites,
  updateFavoriteEntry,
  validateFavoritesSnapshot,
  type FavoritePalette,
} from './favorites'
import type { StorageLike } from './storage'

const BASE_INPUT = {
  colors: ['#FF0000', '#00FF00', '#0000FF'],
  harmony: 'triadic' as const,
  mood: 'vivid' as const,
}

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Record<string, string>
} {
  const data = { ...initial }
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value
    },
  }
}

function makeFavorite(index: number, patch: Partial<FavoritePalette> = {}): FavoritePalette {
  const hex = (index + 1).toString(16).padStart(2, '0').toUpperCase()
  return {
    id: `fav-${index}`,
    name: `Palette ${index}`,
    tags: ['warm'],
    colors: [`#${hex}0000`, '#00FF00'],
    harmony: 'auto',
    mood: 'auto',
    createdAt: 1000 + index,
    ...patch,
  }
}

describe('favorite normalization', () => {
  it('normalizes optional names and comma-separated tags', () => {
    expect(normalizeFavoriteName('  Sunset trio  ')).toBe('Sunset trio')
    expect(normalizeFavoriteName(undefined)).toBe('')
    expect(normalizeFavoriteTags(' warm, sunset ,warm,  brand   colors, , ')).toEqual([
      'warm',
      'sunset',
      'brand colors',
    ])
    expect(normalizeFavoriteTags(['Warm', 'warm', ' soft '])).toEqual(['Warm', 'soft'])
    expect(normalizeFavoriteTags(undefined)).toEqual([])
  })
})

describe('saveFavoriteEntry', () => {
  it('creates normalized newest-first favorites with ids/timestamps and optional metadata', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    const saved = saveFavoriteEntry([], {
      colors: ['#ff0000', '00ff00'],
      harmony: 'triadic',
      mood: 'vivid',
      name: '  Brand core ',
      tags: 'brand, primary, Brand',
    })
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({
      name: 'Brand core',
      tags: ['brand', 'primary'],
      colors: ['#FF0000', '#00FF00'],
      harmony: 'triadic',
      mood: 'vivid',
      createdAt: 1_700_000_000_000,
    })
    expect(saved[0].id).toBeTruthy()

    const oldest = [makeFavorite(1, { id: 'old' })]
    const next = saveFavoriteEntry(oldest, {
      ...BASE_INPUT,
      createdAt: 1234,
      id: 'fixed-id',
    })
    expect(next.map((entry) => entry.id)).toEqual(['fixed-id', 'old'])
    expect(next[0]).toMatchObject({
      id: 'fixed-id',
      name: '',
      tags: [],
      createdAt: 1234,
    })
  })

  it('updates the matching palette entry instead of duplicating it', () => {
    const initial = saveFavoriteEntry([], {
      ...BASE_INPUT,
      name: 'First',
      tags: 'warm',
      id: 'fav',
      createdAt: 10,
    })
    const renamed = saveFavoriteEntry(initial, {
      ...BASE_INPUT,
      colors: ['#ff0000', '00ff00', '0000ff'],
      name: 'Updated',
      tags: 'cool, night',
    })
    expect(renamed).toHaveLength(1)
    expect(renamed[0]).toMatchObject({
      id: 'fav',
      name: 'Updated',
      tags: ['cool', 'night'],
      createdAt: 10,
    })
    // Settings differentiate otherwise identical colors.
    const differentSettings = saveFavoriteEntry(renamed, {
      ...BASE_INPUT,
      harmony: 'auto',
      mood: 'vivid',
      id: 'second',
      createdAt: 20,
    })
    expect(differentSettings.map((entry) => entry.id)).toEqual(['second', 'fav'])
  })

  it('ignores invalid palettes and gives conflicting ids a fresh id', () => {
    const entries = [makeFavorite(1, { id: 'duplicate' })]
    expect(
      saveFavoriteEntry(entries, { ...BASE_INPUT, colors: ['#FF0000', 'nope'] }),
    ).toBe(entries)
    expect(
      saveFavoriteEntry(entries, { ...BASE_INPUT, colors: ['#FF0000'] }),
    ).toBe(entries)
    expect(
      saveFavoriteEntry(entries, {
        ...BASE_INPUT,
        colors: Array.from({ length: 17 }, () => '#FF0000'),
      }),
    ).toBe(entries)
    expect(
      saveFavoriteEntry(entries, {
        ...BASE_INPUT,
        colors: ['#FF0000', '#00FF00'],
        harmony: 'bogus' as never,
      }),
    ).toBe(entries)

    const added = saveFavoriteEntry(entries, {
      ...BASE_INPUT,
      colors: ['#123456', '#654321'],
      id: 'duplicate',
    })
    expect(added).toHaveLength(2)
    expect(added[0].id).not.toBe('duplicate')
  })

  it('caps the list at the favorites limit', () => {
    let entries: FavoritePalette[] = []
    for (let index = 0; index < FAVORITES_LIMIT + 5; index += 1) {
      const hex = (index + 1).toString(16).padStart(2, '0').toUpperCase()
      entries = saveFavoriteEntry(entries, {
        colors: [`#${hex}0000`, '#00FF00'],
        harmony: 'auto',
        mood: 'auto',
        createdAt: index,
        id: `id-${index}`,
      })
    }
    expect(entries).toHaveLength(FAVORITES_LIMIT)
    expect(entries[0].id).toBe(`id-${FAVORITES_LIMIT + 4}`)
    expect(entries[FAVORITES_LIMIT - 1].id).toBe('id-5')
    expect(entries.some((entry) => entry.id === 'id-4')).toBe(false)
  })
})

describe('favorite editing, deletion, matching, filtering', () => {
  it('updates name/tags in place and ignores unknown ids or no-op patches', () => {
    const entries = [
      makeFavorite(2, { id: 'b', name: 'Beach', tags: ['summer'] }),
      makeFavorite(1, { id: 'a', name: 'Forest', tags: ['green'] }),
    ]
    const updated = updateFavoriteEntry(entries, 'a', {
      name: '  Deep forest ',
      tags: 'green, calm',
    })
    expect(updated[1]).toMatchObject({ id: 'a', name: 'Deep forest', tags: ['green', 'calm'] })
    expect(updated.map((entry) => entry.id)).toEqual(['b', 'a'])
    expect(updateFavoriteEntry(entries, 'missing', { name: 'x' })).toBe(entries)
    expect(updateFavoriteEntry(entries, 'a', { name: 'Forest', tags: 'green' })).toBe(entries)
  })

  it('deletes by id without mutating the existing list', () => {
    const entries = [makeFavorite(2, { id: 'b' }), makeFavorite(1, { id: 'a' })]
    const next = deleteFavoriteEntry(entries, 'b')
    expect(next.map((entry) => entry.id)).toEqual(['a'])
    expect(deleteFavoriteEntry(entries, 'missing')).toBe(entries)
    expect(entries).toHaveLength(2)
  })

  it('matches palettes by normalized colors and both settings fields', () => {
    const favorite = makeFavorite(1, {
      colors: ['#FF0000', '#00FF00'],
      harmony: 'triadic',
      mood: 'vivid',
    })
    expect(
      favoriteMatchesPalette(favorite, ['#ff0000', '00ff00'], {
        harmony: 'triadic',
        mood: 'vivid',
      }),
    ).toBe(true)
    expect(
      favoriteMatchesPalette(favorite, ['#00FF00', '#FF0000'], {
        harmony: 'triadic',
        mood: 'vivid',
      }),
    ).toBe(false)
    expect(
      favoriteMatchesPalette(favorite, ['#FF0000', '#00FF00'], {
        harmony: 'auto',
        mood: 'vivid',
      }),
    ).toBe(false)
  })

  it('filters by name, tags, hex, harmony/mood, and multi-token queries', () => {
    const entries = [
      makeFavorite(1, {
        id: 'sunset',
        name: 'Sunset trio',
        tags: ['warm', 'evening'],
        colors: ['#FF5733', '#FFD166', '#FFAA00'],
        harmony: 'triadic',
        mood: 'vivid',
      }),
      makeFavorite(2, {
        id: 'ocean',
        name: 'Ocean calm',
        tags: ['cool', 'blue'],
        colors: ['#003366', '#3399FF', '#CCEEFF'],
        harmony: 'auto',
        mood: 'soft',
      }),
    ]
    expect(filterFavoriteEntries(entries, '').map((entry) => entry.id)).toEqual([
      'sunset',
      'ocean',
    ])
    expect(filterFavoriteEntries(entries, '  ').map((entry) => entry.id)).toEqual([
      'sunset',
      'ocean',
    ])
    expect(filterFavoriteEntries(entries, 'SUNSET').map((entry) => entry.id)).toEqual([
      'sunset',
    ])
    expect(filterFavoriteEntries(entries, '#cool').map((entry) => entry.id)).toEqual(['ocean'])
    expect(filterFavoriteEntries(entries, 'ff5733').map((entry) => entry.id)).toEqual([
      'sunset',
    ])
    expect(filterFavoriteEntries(entries, 'triadic vivid').map((entry) => entry.id)).toEqual([
      'sunset',
    ])
    expect(filterFavoriteEntries(entries, 'warm ocean')).toEqual([])
    expect(filterFavoriteEntries(entries, 'soft').map((entry) => entry.id)).toEqual(['ocean'])
  })
})

describe('favorites import/export and persistence', () => {
  it('round-trips serialized favorites and parses valid JSON', () => {
    const entries = [makeFavorite(2, { id: 'b' }), makeFavorite(1, { id: 'a' })]
    const raw = serializeFavorites(entries)
    expect(JSON.parse(raw).version).toBe(1)
    expect(parseFavoritesJson(raw)).toEqual({ ok: true, entries })
    expect(parseFavoritesJson('{broken')).toEqual({ ok: false, error: 'Invalid JSON file.' })
    expect(parseFavoritesJson(JSON.stringify({ version: 2, entries: [] }))).toEqual({
      ok: false,
      error: 'Unsupported favorites file.',
    })
    expect(parseFavoritesJson(JSON.stringify({ version: 1, entries: 'nope' }))).toEqual({
      ok: false,
      error: 'Unsupported favorites file.',
    })
  })

  it('merges imported favorites, skipping duplicate ids/palettes and sorting newest first', () => {
    const existing = [makeFavorite(1, { id: 'a', createdAt: 100 })]
    const imported = [
      makeFavorite(1, { id: 'dup-id', createdAt: 200 }), // same palette as existing a
      makeFavorite(2, { id: 'a', createdAt: 300 }), // duplicate id
      makeFavorite(3, { id: 'newest', createdAt: 500 }),
      makeFavorite(4, { id: 'older', createdAt: 50 }),
    ]
    const merged = mergeFavoriteEntries(existing, imported)
    expect(merged.map((entry) => entry.id)).toEqual(['newest', 'a', 'older'])
    expect(merged[0].createdAt).toBe(500)
  })

  it('validates snapshots, skipping malformed entries and duplicate ids', () => {
    const valid = {
      id: 'ok',
      name: '  Good  ',
      tags: [' Warm ', 'warm', ''],
      colors: ['#ff0000', '00ff00'],
      harmony: 'triadic',
      mood: 'vivid',
      createdAt: 500,
    }
    const result = validateFavoritesSnapshot({
      version: 1,
      entries: [
        valid,
        { ...valid, id: 'ok' },
        { ...valid, id: 'bad-hex', colors: ['#FF0000', 'nope'] },
        { ...valid, id: 'bad-mode', harmony: 'nope' },
        { ...valid, id: 'bad-tags', tags: 'warm' },
        { ...valid, id: 'bad-time', createdAt: Number.NaN },
        { ...valid, id: '', },
        null,
        'string',
        { ...valid, id: 'second', name: undefined, tags: undefined, createdAt: 100 },
      ],
    })
    expect(result.map((entry) => entry.id)).toEqual(['ok', 'second'])
    expect(result[0]).toMatchObject({ name: 'Good', tags: ['Warm'] })
    expect(result[1]).toMatchObject({ name: '', tags: [] })

    const oversized = {
      version: 1,
      entries: Array.from({ length: FAVORITES_LIMIT + 10 }, (_, index) => ({
        ...valid,
        id: `id-${index}`,
        createdAt: index,
      })),
    }
    expect(validateFavoritesSnapshot(oversized)).toHaveLength(FAVORITES_LIMIT)
    expect(validateFavoritesSnapshot(null)).toEqual([])
    expect(validateFavoritesSnapshot({ version: 2, entries: [] })).toEqual([])
  })

  it('persists separately and handles corrupt/quota storage silently', () => {
    const storage = memoryStorage()
    const entries = [makeFavorite(2, { id: 'b' }), makeFavorite(1, { id: 'a' })]
    saveStoredFavorites(entries, storage)
    expect(storage.data[FAVORITES_STORAGE_KEY]).toBeTruthy()
    expect(readStoredFavorites(storage)).toEqual(entries)

    expect(readStoredFavorites(memoryStorage({ [FAVORITES_STORAGE_KEY]: '{bad' }))).toEqual([])
    expect(readStoredFavorites(null)).toEqual([])

    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(readStoredFavorites(throwing)).toEqual([])
    expect(() => saveStoredFavorites(entries, throwing)).not.toThrow()
    expect(() => saveStoredFavorites([], null)).not.toThrow()
  })

  it('migrates legacy pre-rename favorites storage to the new key', () => {
    const entries = [makeFavorite(2, { id: 'b' }), makeFavorite(1, { id: 'a' })]
    const storage = memoryStorage({
      [LEGACY_FAVORITES_STORAGE_KEY]: JSON.stringify({ version: 1, entries }),
    })
    expect(readStoredFavorites(storage)).toEqual(entries)
    expect(JSON.parse(storage.data[FAVORITES_STORAGE_KEY])).toEqual({
      version: 1,
      entries,
    })

    const newer = [makeFavorite(3, { id: 'c', name: 'Newer' })]
    const both = memoryStorage({
      [LEGACY_FAVORITES_STORAGE_KEY]: JSON.stringify({ version: 1, entries }),
      [FAVORITES_STORAGE_KEY]: JSON.stringify({ version: 1, entries: newer }),
    })
    expect(readStoredFavorites(both)).toEqual(newer)
  })
})
