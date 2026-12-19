import { describe, expect, it, vi } from 'vitest'
import { HISTORY_STORAGE_KEY, LEGACY_HISTORY_STORAGE_KEY, PALETTE_HISTORY_LIMIT } from '../config'
import {
  clearHistoryEntries,
  deleteHistoryEntry,
  formatHistoryAbsoluteTime,
  formatHistoryIsoTime,
  formatRelativeHistoryTime,
  historyRecordMatchesPalette,
  readStoredHistory,
  recordHistoryEntry,
  saveStoredHistory,
  validateHistorySnapshot,
  type PaletteHistoryRecord,
} from './paletteHistory'
import type { StorageLike } from './storage'

const BASE = { colors: ['#FF0000', '#00FF00'], harmony: 'auto' as const, mood: 'auto' as const }
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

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

function makeEntry(index: number, patch: Partial<PaletteHistoryRecord> = {}): PaletteHistoryRecord {
  return {
    id: `entry-${index}`,
    colors: [`#${(index + 1).toString(16).padStart(2, '0')}0000`, '#00FF00'],
    harmony: 'auto',
    mood: 'auto',
    createdAt: 1_000 + index,
    ...patch,
  }
}

describe('recordHistoryEntry', () => {
  it('creates a normalized newest-first entry with a stable id and timestamp', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    const recorded = recordHistoryEntry([], {
      colors: ['#ff0000', '00ff00'],
      harmony: 'triadic',
      mood: 'vivid',
    })
    expect(recorded).toHaveLength(1)
    expect(recorded[0]).toMatchObject({
      colors: ['#FF0000', '#00FF00'],
      harmony: 'triadic',
      mood: 'vivid',
      createdAt: 1_700_000_000_000,
    })
    expect(recorded[0].id).toMatch(/\S+/)

    const previous = [makeEntry(1, { id: 'older' })]
    const next = recordHistoryEntry(previous, {
      ...BASE,
      colors: ['#0000FF', '#FFFF00'],
      createdAt: 1234,
      id: 'fixed-id',
    })
    expect(next.map((entry) => entry.id)).toEqual(['fixed-id', 'older'])
    expect(next[0]).toMatchObject({
      id: 'fixed-id',
      colors: ['#0000FF', '#FFFF00'],
      createdAt: 1234,
    })
    expect(previous.map((entry) => entry.id)).toEqual(['older'])
  })

  it('does not record consecutive duplicates (including normalized lowercase input)', () => {
    const first = recordHistoryEntry([], { ...BASE, id: 'first', createdAt: 10 })
    const duplicate = recordHistoryEntry(first, {
      ...BASE,
      colors: ['#ff0000', '00ff00'],
      id: 'second',
      createdAt: 20,
    })
    expect(duplicate).toBe(first)
    expect(duplicate).toHaveLength(1)

    // A settings change or color change is a new consecutive state.
    const changedSettings = recordHistoryEntry(duplicate, {
      ...BASE,
      harmony: 'triadic',
      id: 'settings',
      createdAt: 30,
    })
    expect(changedSettings.map((entry) => entry.id)).toEqual(['settings', 'first'])

    // Non-consecutive duplicates are allowed (A → B → A).
    const b = recordHistoryEntry(changedSettings, {
      ...BASE,
      colors: ['#0000FF', '#FFFF00'],
      id: 'b',
      createdAt: 40,
    })
    const againA = recordHistoryEntry(b, { ...BASE, id: 'a-again', createdAt: 50 })
    expect(againA.map((entry) => entry.id)).toEqual(['a-again', 'b', 'settings', 'first'])
  })

  it('caps the list at 100 entries, evicting the oldest', () => {
    let entries: PaletteHistoryRecord[] = []
    for (let index = 0; index < PALETTE_HISTORY_LIMIT + 5; index += 1) {
      entries = recordHistoryEntry(entries, {
        colors: [`#${(index + 1).toString(16).padStart(2, '0')}0000`, '#00FF00'],
        harmony: 'auto',
        mood: 'auto',
        createdAt: index,
        id: `id-${index}`,
      })
    }
    expect(entries).toHaveLength(PALETTE_HISTORY_LIMIT)
    expect(entries[0].id).toBe(`id-${PALETTE_HISTORY_LIMIT + 4}`)
    expect(entries[PALETTE_HISTORY_LIMIT - 1].id).toBe('id-5')
    expect(entries.some((entry) => entry.id === 'id-4')).toBe(false)
  })

  it('ignores invalid colors and settings without changing the list', () => {
    const entries = [makeEntry(1)]
    expect(
      recordHistoryEntry(entries, { ...BASE, colors: ['#FF0000', 'nope'] }),
    ).toBe(entries)
    expect(recordHistoryEntry(entries, { ...BASE, colors: ['#FF0000'] })).toBe(entries)
    expect(
      recordHistoryEntry(entries, {
        ...BASE,
        colors: Array.from({ length: 17 }, () => '#FF0000'),
      }),
    ).toBe(entries)
    expect(
      recordHistoryEntry(entries, {
        ...BASE,
        colors: ['#FF0000', '#00FF00'],
        harmony: 'invalid' as never,
      }),
    ).toBe(entries)
  })
})

describe('deleteHistoryEntry and clearHistoryEntries', () => {
  it('deletes by id and leaves unknown ids unchanged', () => {
    const entries = [makeEntry(3, { id: 'c' }), makeEntry(2, { id: 'b' }), makeEntry(1, { id: 'a' })]
    const removed = deleteHistoryEntry(entries, 'b')
    expect(removed.map((entry) => entry.id)).toEqual(['c', 'a'])
    const missing = deleteHistoryEntry(entries, 'missing')
    expect(missing).toBe(entries)
    expect(entries).toHaveLength(3)
  })

  it('returns an empty list for clear', () => {
    expect(clearHistoryEntries()).toEqual([])
  })
})

describe('historyRecordMatchesPalette', () => {
  it('matches normalized colors and both settings fields', () => {
    const record = makeEntry(1, {
      colors: ['#FF0000', '#00FF00'],
      harmony: 'triadic',
      mood: 'vivid',
    })
    const settings = { harmony: 'triadic' as const, mood: 'vivid' as const }
    expect(historyRecordMatchesPalette(record, ['#FF0000', '#00FF00'], settings)).toBe(true)
    expect(historyRecordMatchesPalette(record, ['#ff0000', '00ff00'], settings)).toBe(true)
    expect(historyRecordMatchesPalette(record, ['#00FF00', '#FF0000'], settings)).toBe(false)
    expect(historyRecordMatchesPalette(record, ['#FF0000'], settings)).toBe(false)
    expect(
      historyRecordMatchesPalette(record, ['#FF0000', '#00FF00'], {
        harmony: 'auto',
        mood: 'vivid',
      }),
    ).toBe(false)
    expect(
      historyRecordMatchesPalette(record, ['#FF0000', '#00FF00'], {
        harmony: 'triadic',
        mood: 'auto',
      }),
    ).toBe(false)
  })
})

describe('history persistence', () => {
  it('round-trips through versioned local storage separately from the palette key', () => {
    const storage = memoryStorage()
    const entries = [
      makeEntry(2, { createdAt: 2_000, harmony: 'triadic', mood: 'vivid' }),
      makeEntry(1, { createdAt: 1_000 }),
    ]
    saveStoredHistory(entries, storage)
    expect(storage.data[HISTORY_STORAGE_KEY]).toBeTruthy()
    const raw = JSON.parse(storage.data[HISTORY_STORAGE_KEY])
    expect(raw.version).toBe(1)
    expect(raw.entries).toHaveLength(2)
    expect(readStoredHistory(storage)).toEqual(entries)
  })

  it('handles corrupt JSON, wrong versions, and malformed snapshots safely', () => {
    const storage = memoryStorage({ [HISTORY_STORAGE_KEY]: '{not json' })
    expect(readStoredHistory(storage)).toEqual([])

    expect(validateHistorySnapshot(null)).toEqual([])
    expect(validateHistorySnapshot([])).toEqual([])
    expect(validateHistorySnapshot({ version: 2, entries: [] })).toEqual([])
    expect(validateHistorySnapshot({ version: 1, entries: 'nope' })).toEqual([])
    expect(validateHistorySnapshot({ version: 1 })).toEqual([])
  })

  it('migrates legacy pre-rename history storage to the new key', () => {
    const entries = [
      makeEntry(2, { createdAt: 2_000, harmony: 'triadic', mood: 'vivid' }),
      makeEntry(1, { createdAt: 1_000 }),
    ]
    const storage = memoryStorage({
      [LEGACY_HISTORY_STORAGE_KEY]: JSON.stringify({ version: 1, entries }),
    })
    expect(readStoredHistory(storage)).toEqual(entries)
    expect(JSON.parse(storage.data[HISTORY_STORAGE_KEY])).toEqual({
      version: 1,
      entries,
    })

    const newer = [makeEntry(3, { createdAt: 3_000, mood: 'soft' })]
    const both = memoryStorage({
      [LEGACY_HISTORY_STORAGE_KEY]: JSON.stringify({ version: 1, entries }),
      [HISTORY_STORAGE_KEY]: JSON.stringify({ version: 1, entries: newer }),
    })
    expect(readStoredHistory(both)).toEqual(newer)
  })

  it('drops invalid entries, normalizes colors, dedupes ids, and caps at 100', () => {
    const valid = {
      id: 'ok',
      colors: ['#ff0000', '00ff00'],
      harmony: 'triadic',
      mood: 'vivid',
      createdAt: 500,
    }
    const snapshot = {
      version: 1,
      entries: [
        valid,
        { ...valid, id: 'ok' }, // duplicate id skipped
        { ...valid, id: 'bad-hex', colors: ['#FF0000', 'nope'] },
        { ...valid, id: 'too-few', colors: ['#FF0000'] },
        { ...valid, id: 'bad-mode', harmony: 'nope' },
        { ...valid, id: 'bad-mood', mood: 'nope' },
        { ...valid, id: 'bad-time', createdAt: Number.NaN },
        { ...valid, id: 'negative-time', createdAt: -1 },
        { ...valid, id: '' },
        null,
        'string',
        { ...valid, id: 'second', createdAt: 100 },
      ],
    }
    const result = validateHistorySnapshot(snapshot)
    expect(result.map((entry) => entry.id)).toEqual(['ok', 'second'])
    expect(result[0].colors).toEqual(['#FF0000', '#00FF00'])

    const oversized = {
      version: 1,
      entries: Array.from({ length: PALETTE_HISTORY_LIMIT + 20 }, (_, index) => ({
        ...valid,
        id: `id-${index}`,
        createdAt: index,
      })),
    }
    expect(validateHistorySnapshot(oversized)).toHaveLength(PALETTE_HISTORY_LIMIT)
  })

  it('silently ignores storage failures and missing storage', () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(readStoredHistory(throwing)).toEqual([])
    expect(() => saveStoredHistory([makeEntry(1)], throwing)).not.toThrow()
    expect(readStoredHistory(null)).toEqual([])
    expect(() => saveStoredHistory([], null)).not.toThrow()
  })
})

describe('history time formatting', () => {
  it('formats relative and absolute timestamps', () => {
    const now = 1_700_000_000_000
    expect(formatRelativeHistoryTime(now - 5_000, now)).toBe('Just now')
    expect(formatRelativeHistoryTime(now - 5 * 60_000, now)).toBe('5 min ago')
    expect(formatRelativeHistoryTime(now - 2 * HOUR, now)).toBe('2 hr ago')
    expect(formatRelativeHistoryTime(now - 3 * DAY, now)).toBe('3 days ago')
    expect(formatRelativeHistoryTime(now - 14 * DAY, now)).toBe('2 wk ago')
    expect(formatRelativeHistoryTime(now - 60 * DAY, now)).toBe('2 mo ago')
    expect(formatRelativeHistoryTime(now - 400 * DAY, now)).toBe('1 yr ago')
    expect(formatHistoryIsoTime(123456789)).toBe(new Date(123456789).toISOString())
    expect(formatHistoryAbsoluteTime(123456789)).not.toBe('')
    expect(formatHistoryAbsoluteTime(Number.NaN)).toBe('Unknown time')
  })
})
