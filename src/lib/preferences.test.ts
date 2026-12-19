import { describe, expect, it } from 'vitest'
import { PREFERENCES_STORAGE_KEY } from '../config'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  preferencesEqual,
  readStoredPreferences,
  saveStoredPreferences,
  validatePreferencesSnapshot,
  type GenerationPreferences,
} from './preferences'
import type { StorageLike } from './storage'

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

describe('generation preferences', () => {
  it('defaults to 5 colors, Auto harmony, and Auto mood', () => {
    expect(DEFAULT_PREFERENCES).toEqual({
      colorCount: 5,
      harmony: 'auto',
      mood: 'auto',
    })
  })

  it('normalizes counts and invalid mode values', () => {
    expect(
      normalizePreferences({ colorCount: 8, harmony: 'triadic', mood: 'vivid' }),
    ).toEqual({ colorCount: 8, harmony: 'triadic', mood: 'vivid' })
    expect(normalizePreferences({ colorCount: 1, harmony: 'auto', mood: 'auto' }).colorCount).toBe(2)
    expect(normalizePreferences({ colorCount: 99, harmony: 'auto', mood: 'auto' }).colorCount).toBe(16)
    expect(normalizePreferences({ colorCount: 7.4, harmony: 'auto', mood: 'auto' }).colorCount).toBe(7)
    expect(
      normalizePreferences({
        colorCount: Number.NaN,
        harmony: 'nope' as GenerationPreferences['harmony'],
        mood: 'wrong' as GenerationPreferences['mood'],
      }),
    ).toEqual(DEFAULT_PREFERENCES)
  })

  it('validates snapshots field-by-field and falls back for bad versions/shapes', () => {
    expect(
      validatePreferencesSnapshot({
        version: 1,
        preferences: { colorCount: 12, harmony: 'analogous', mood: 'moody' },
      }),
    ).toEqual({ colorCount: 12, harmony: 'analogous', mood: 'moody' })
    expect(
      validatePreferencesSnapshot({
        version: 1,
        preferences: { colorCount: 99, harmony: 'bad', mood: 'soft' },
      }),
    ).toEqual({ colorCount: 16, harmony: 'auto', mood: 'soft' })

    for (const bad of [
      null,
      'nope',
      {},
      { version: 2, preferences: { colorCount: 8 } },
      { version: 1, preferences: null },
      { version: 1, preferences: 'bad' },
    ]) {
      expect(validatePreferencesSnapshot(bad)).toEqual(DEFAULT_PREFERENCES)
    }
  })

  it('compares preferences by value', () => {
    expect(preferencesEqual(DEFAULT_PREFERENCES, { ...DEFAULT_PREFERENCES })).toBe(true)
    expect(
      preferencesEqual(DEFAULT_PREFERENCES, { ...DEFAULT_PREFERENCES, colorCount: 6 }),
    ).toBe(false)
    expect(
      preferencesEqual(DEFAULT_PREFERENCES, { ...DEFAULT_PREFERENCES, harmony: 'triadic' }),
    ).toBe(false)
    expect(preferencesEqual(DEFAULT_PREFERENCES, { ...DEFAULT_PREFERENCES, mood: 'vivid' })).toBe(
      false,
    )
  })

  it('round-trips through the versioned preferences key and tolerates bad storage', () => {
    const storage = memoryStorage()
    const preferences: GenerationPreferences = {
      colorCount: 9,
      harmony: 'tetradic',
      mood: 'balanced',
    }
    saveStoredPreferences(preferences, storage)
    expect(JSON.parse(storage.data[PREFERENCES_STORAGE_KEY])).toEqual({
      version: 1,
      preferences,
    })
    expect(readStoredPreferences(storage)).toEqual(preferences)

    expect(readStoredPreferences(memoryStorage())).toEqual(DEFAULT_PREFERENCES)
    expect(readStoredPreferences(null)).toEqual(DEFAULT_PREFERENCES)
    expect(
      readStoredPreferences(memoryStorage({ [PREFERENCES_STORAGE_KEY]: '{bad' })),
    ).toEqual(DEFAULT_PREFERENCES)
    expect(
      readStoredPreferences(
        memoryStorage({ [PREFERENCES_STORAGE_KEY]: JSON.stringify({ version: 2 }) }),
      ),
    ).toEqual(DEFAULT_PREFERENCES)

    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(readStoredPreferences(throwing)).toEqual(DEFAULT_PREFERENCES)
    expect(() => saveStoredPreferences(preferences, throwing)).not.toThrow()
    expect(() => saveStoredPreferences(preferences, null)).not.toThrow()
  })
})
