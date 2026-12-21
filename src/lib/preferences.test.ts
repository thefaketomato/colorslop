import { describe, expect, it } from 'vitest'
import { PREFERENCES_STORAGE_KEY } from '../config'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  preferencesEqual,
  readStoredPreferences,
  saveStoredPreferences,
  validatePreferencesSnapshot,
  type Preferences,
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

const CUSTOM_PREFERENCES: Preferences = {
  colorCount: 9,
  harmony: 'tetradic',
  mood: 'balanced',
  showColorNames: false,
  roundedSwatches: false,
}

describe('preferences', () => {
  it('defaults to 5 colors, Auto harmony/mood, names shown, and rounded swatches', () => {
    expect(DEFAULT_PREFERENCES).toEqual({
      colorCount: 5,
      harmony: 'auto',
      mood: 'auto',
      showColorNames: true,
      roundedSwatches: true,
    })
  })

  it('normalizes counts, invalid modes, and display booleans', () => {
    expect(normalizePreferences(CUSTOM_PREFERENCES)).toEqual(CUSTOM_PREFERENCES)
    expect(
      normalizePreferences({ colorCount: 8, harmony: 'triadic', mood: 'vivid' }),
    ).toEqual({
      colorCount: 8,
      harmony: 'triadic',
      mood: 'vivid',
      showColorNames: true,
      roundedSwatches: true,
    })
    expect(normalizePreferences({ colorCount: 1, harmony: 'auto', mood: 'auto' }).colorCount).toBe(2)
    expect(normalizePreferences({ colorCount: 99, harmony: 'auto', mood: 'auto' }).colorCount).toBe(16)
    expect(normalizePreferences({ colorCount: 7.4, harmony: 'auto', mood: 'auto' }).colorCount).toBe(7)
    expect(
      normalizePreferences({
        colorCount: Number.NaN,
        harmony: 'nope' as Preferences['harmony'],
        mood: 'wrong' as Preferences['mood'],
        showColorNames: 'yes' as unknown as boolean,
        roundedSwatches: 0 as unknown as boolean,
      }),
    ).toEqual(DEFAULT_PREFERENCES)
  })

  it('validates snapshots field-by-field, including legacy snapshots without display booleans', () => {
    // Older v1 snapshots lacked the display booleans and must load with defaults.
    expect(
      validatePreferencesSnapshot({
        version: 1,
        preferences: { colorCount: 12, harmony: 'analogous', mood: 'moody' },
      }),
    ).toEqual({
      colorCount: 12,
      harmony: 'analogous',
      mood: 'moody',
      showColorNames: true,
      roundedSwatches: true,
    })
    expect(
      validatePreferencesSnapshot({
        version: 1,
        preferences: {
          colorCount: 99,
          harmony: 'bad',
          mood: 'soft',
          showColorNames: false,
          roundedSwatches: 'nope',
        },
      }),
    ).toEqual({
      colorCount: 16,
      harmony: 'auto',
      mood: 'soft',
      showColorNames: false,
      roundedSwatches: true,
    })
    expect(
      validatePreferencesSnapshot({
        version: 1,
        preferences: { ...CUSTOM_PREFERENCES },
      }),
    ).toEqual(CUSTOM_PREFERENCES)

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
    expect(
      preferencesEqual(DEFAULT_PREFERENCES, {
        ...DEFAULT_PREFERENCES,
        showColorNames: false,
      }),
    ).toBe(false)
    expect(
      preferencesEqual(DEFAULT_PREFERENCES, {
        ...DEFAULT_PREFERENCES,
        roundedSwatches: false,
      }),
    ).toBe(false)
  })

  it('round-trips through the versioned preferences key and tolerates bad storage', () => {
    const storage = memoryStorage()
    saveStoredPreferences(CUSTOM_PREFERENCES, storage)
    expect(JSON.parse(storage.data[PREFERENCES_STORAGE_KEY])).toEqual({
      version: 1,
      preferences: CUSTOM_PREFERENCES,
    })
    expect(readStoredPreferences(storage)).toEqual(CUSTOM_PREFERENCES)

    expect(readStoredPreferences(memoryStorage())).toEqual(DEFAULT_PREFERENCES)
    expect(readStoredPreferences(null)).toEqual(DEFAULT_PREFERENCES)
    expect(
      readStoredPreferences(
        memoryStorage({
          [PREFERENCES_STORAGE_KEY]: JSON.stringify({
            version: 1,
            preferences: { colorCount: 7, harmony: 'triadic', mood: 'soft' },
          }),
        }),
      ),
    ).toEqual({
      colorCount: 7,
      harmony: 'triadic',
      mood: 'soft',
      showColorNames: true,
      roundedSwatches: true,
    })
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
    expect(() => saveStoredPreferences(CUSTOM_PREFERENCES, throwing)).not.toThrow()
    expect(() => saveStoredPreferences(CUSTOM_PREFERENCES, null)).not.toThrow()
  })
})
