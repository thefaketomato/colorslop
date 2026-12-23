import { describe, expect, it } from 'vitest'
import { LEGACY_PALETTE_STORAGE_KEY, STORAGE_KEY } from '../config'
import { readStoredPalette, saveStoredPalette, validateSnapshot } from './storage'
import type { StorageLike } from './storage'

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial }
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value
    },
  }
}

const SNAPSHOT = {
  colors: ['#FF0000', '#00FF00'],
  locked: [true, false],
  harmony: 'triadic' as const,
  mood: 'vivid' as const,
  anchorIndex: null,
}

describe('validateSnapshot', () => {
  it('accepts normalized palettes with locks and settings', () => {
    expect(
      validateSnapshot({
        colors: ['#ff0000', '00ff00'],
        locked: [true, false],
        harmony: 'triadic',
        mood: 'vivid',
      }),
    ).toEqual(SNAPSHOT)
  })

  it('loads older snapshots without settings as Auto/Auto', () => {
    expect(
      validateSnapshot({ colors: ['#FF0000', '#00FF00'], locked: [true, false] }),
    ).toEqual({
      colors: ['#FF0000', '#00FF00'],
      locked: [true, false],
      harmony: 'auto',
      mood: 'auto',
      anchorIndex: null,
    })
  })

  it('keeps a valid explicit anchor and normalizes invalid anchors to Automatic', () => {
    expect(
      validateSnapshot({
        colors: ['#FF0000', '#00FF00', '#0000FF'],
        locked: [true, true, false],
        harmony: 'triadic',
        mood: 'balanced',
        anchorIndex: 1,
      })?.anchorIndex,
    ).toBe(1)

    for (const anchorIndex of [-1, 3, 1.5, '1', null, undefined]) {
      expect(
        validateSnapshot({
          colors: ['#FF0000', '#00FF00'],
          locked: [true, false],
          anchorIndex,
        })?.anchorIndex,
      ).toBeNull()
    }
  })

  it('falls back to Auto for unknown settings values', () => {
    expect(
      validateSnapshot({
        colors: ['#FF0000', '#00FF00'],
        locked: [false, false],
        harmony: 'triad',
        mood: 'pastel',
      }),
    ).toEqual({
      colors: ['#FF0000', '#00FF00'],
      locked: [false, false],
      harmony: 'auto',
      mood: 'auto',
      anchorIndex: null,
    })
  })

  it('accepts Auto explicitly and partial settings', () => {
    expect(
      validateSnapshot({
        colors: ['#FF0000', '#00FF00'],
        harmony: 'monochromatic',
        mood: 'nope',
      }),
    ).toMatchObject({ harmony: 'monochromatic', mood: 'auto' })
    expect(
      validateSnapshot({
        colors: ['#FF0000', '#00FF00'],
        harmony: 'auto',
        mood: 'soft',
      }),
    ).toMatchObject({ harmony: 'auto', mood: 'soft' })
  })

  it('defaults missing or malformed locks to unlocked', () => {
    expect(validateSnapshot({ colors: ['#FF0000', '#00FF00'] })).toEqual({
      colors: ['#FF0000', '#00FF00'],
      locked: [false, false],
      harmony: 'auto',
      mood: 'auto',
      anchorIndex: null,
    })
    expect(validateSnapshot({ colors: ['#FF0000', '#00FF00'], locked: [true] })).toEqual({
      colors: ['#FF0000', '#00FF00'],
      locked: [false, false],
      harmony: 'auto',
      mood: 'auto',
      anchorIndex: null,
    })
  })

  it('rejects malformed snapshots', () => {
    expect(validateSnapshot(null)).toBeNull()
    expect(validateSnapshot('nope')).toBeNull()
    expect(validateSnapshot({})).toBeNull()
    expect(validateSnapshot({ colors: 'FF0000' })).toBeNull()
    expect(validateSnapshot({ colors: ['#FF0000'] })).toBeNull()
    expect(validateSnapshot({ colors: Array.from({ length: 17 }, () => '#FF0000') })).toBeNull()
    expect(validateSnapshot({ colors: ['#FF0000', 'not-a-color'] })).toBeNull()
    expect(validateSnapshot({ colors: ['#FF0000', 123] })).toBeNull()
  })
})

describe('storage helpers', () => {
  it('returns null when nothing is stored or storage is unavailable', () => {
    expect(readStoredPalette(memoryStorage())).toBeNull()
    expect(readStoredPalette(null)).toBeNull()
  })

  it('saves and reads a palette with settings and an explicit anchor round-trip', () => {
    const storage = memoryStorage()
    const snapshot = { ...SNAPSHOT, anchorIndex: 1 }
    saveStoredPalette(snapshot, storage)
    expect(JSON.parse(storage.data[STORAGE_KEY])).toEqual(snapshot)
    expect(readStoredPalette(storage)).toEqual(snapshot)
  })

  it('normalizes an out-of-range anchor when saving', () => {
    const storage = memoryStorage()
    saveStoredPalette({ ...SNAPSHOT, anchorIndex: 9 }, storage)
    expect(JSON.parse(storage.data[STORAGE_KEY]).anchorIndex).toBeNull()
  })

  it('reads legacy stored JSON without settings', () => {
    const storage = memoryStorage({
      [STORAGE_KEY]: JSON.stringify({ colors: ['#FF0000', '#00FF00'], locked: [true, false] }),
    })
    expect(readStoredPalette(storage)).toEqual({
      colors: ['#FF0000', '#00FF00'],
      locked: [true, false],
      harmony: 'auto',
      mood: 'auto',
      anchorIndex: null,
    })
  })

  it('ignores corrupted JSON', () => {
    const storage = memoryStorage({ [STORAGE_KEY]: '{not json' })
    expect(readStoredPalette(storage)).toBeNull()
  })

  it('migrates legacy pre-rename palette storage to the new key', () => {
    const storage = memoryStorage({
      [LEGACY_PALETTE_STORAGE_KEY]: JSON.stringify(SNAPSHOT),
    })
    expect(readStoredPalette(storage)).toEqual(SNAPSHOT)
    expect(JSON.parse(storage.data[STORAGE_KEY])).toEqual(SNAPSHOT)

    const both = memoryStorage({
      [LEGACY_PALETTE_STORAGE_KEY]: JSON.stringify(SNAPSHOT),
      [STORAGE_KEY]: JSON.stringify({
        ...SNAPSHOT,
        colors: ['#0000FF', '#FFFF00'],
        locked: [false, false],
      }),
    })
    expect(readStoredPalette(both)).toMatchObject({
      colors: ['#0000FF', '#FFFF00'],
      locked: [false, false],
    })
  })

  it('swallows storage exceptions', () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(readStoredPalette(throwing)).toBeNull()
    expect(() => saveStoredPalette(SNAPSHOT, throwing)).not.toThrow()
  })
})
