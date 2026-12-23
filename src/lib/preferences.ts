import { PALETTE_LIMITS } from '../config'
import { isHarmonyMode, isMoodMode, type HarmonyMode, type MoodMode } from './harmonies'
import {
  defaultStorage,
  readVersionedStore,
  writeVersionedStore,
  type StorageLike,
  type VersionedStore,
} from './persistence'

export interface GenerationPreferences {
  /** Starting palette size for fresh palettes (2–16). */
  colorCount: number
  harmony: HarmonyMode
  mood: MoodMode
}

export interface Preferences extends GenerationPreferences {
  /** Show derived color names on swatches and in the color editor preview. */
  showColorNames: boolean
  /** Rounded cards with gaps between them; false renders edge-to-edge bars. */
  roundedSwatches: boolean
}

export interface PreferencesSnapshot {
  version: 1
  preferences: Preferences
}

export const DEFAULT_PREFERENCES: Readonly<Preferences> = {
  colorCount: PALETTE_LIMITS.default,
  harmony: 'auto',
  mood: 'auto',
  showColorNames: true,
  roundedSwatches: true,
}

function clampColorCount(value: number): number {
  return Math.min(PALETTE_LIMITS.max, Math.max(PALETTE_LIMITS.min, Math.round(value)))
}

function booleanOrDefault(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/** Returns a clean preference object with clamped count and valid mode/boolean values. */
export function normalizePreferences(value: Partial<Preferences>): Preferences {
  return {
    colorCount:
      typeof value.colorCount === 'number' && Number.isFinite(value.colorCount)
        ? clampColorCount(value.colorCount)
        : DEFAULT_PREFERENCES.colorCount,
    harmony: isHarmonyMode(value.harmony) ? value.harmony : DEFAULT_PREFERENCES.harmony,
    mood: isMoodMode(value.mood) ? value.mood : DEFAULT_PREFERENCES.mood,
    showColorNames: booleanOrDefault(
      value.showColorNames,
      DEFAULT_PREFERENCES.showColorNames,
    ),
    roundedSwatches: booleanOrDefault(
      value.roundedSwatches,
      DEFAULT_PREFERENCES.roundedSwatches,
    ),
  }
}

export function preferencesEqual(first: Preferences, second: Preferences): boolean {
  return (
    first.colorCount === second.colorCount &&
    first.harmony === second.harmony &&
    first.mood === second.mood &&
    first.showColorNames === second.showColorNames &&
    first.roundedSwatches === second.roundedSwatches
  )
}

/**
 * Validates a persisted preferences snapshot. Missing/corrupt/unsupported
 * snapshots fall back to defaults (5 colors / Auto / Auto / names shown /
 * rounded swatches); supported snapshots sanitize individual fields. Older
 * version-1 snapshots without display booleans load with the defaults.
 */
export function validatePreferencesSnapshot(value: unknown): Preferences {
  if (typeof value !== 'object' || value === null) return { ...DEFAULT_PREFERENCES }
  const snapshot = value as Record<string, unknown>
  if (
    snapshot.version !== 1 ||
    typeof snapshot.preferences !== 'object' ||
    snapshot.preferences === null
  ) {
    return { ...DEFAULT_PREFERENCES }
  }
  const preferences = snapshot.preferences as Record<string, unknown>
  return {
    colorCount:
      typeof preferences.colorCount === 'number' && Number.isFinite(preferences.colorCount)
        ? clampColorCount(preferences.colorCount)
        : DEFAULT_PREFERENCES.colorCount,
    harmony: isHarmonyMode(preferences.harmony)
      ? preferences.harmony
      : DEFAULT_PREFERENCES.harmony,
    mood: isMoodMode(preferences.mood) ? preferences.mood : DEFAULT_PREFERENCES.mood,
    showColorNames: booleanOrDefault(
      preferences.showColorNames,
      DEFAULT_PREFERENCES.showColorNames,
    ),
    roundedSwatches: booleanOrDefault(
      preferences.roundedSwatches,
      DEFAULT_PREFERENCES.roundedSwatches,
    ),
  }
}

const preferencesStore: VersionedStore<Preferences> = {
  name: 'preferences',
  currentVersion: 1,
  validate: (fields) => {
    const preferences = fields.preferences
    if (typeof preferences !== 'object' || preferences === null || Array.isArray(preferences)) {
      return null
    }
    return normalizePreferences(preferences as Partial<Preferences>)
  },
  serialize: (preferences) => ({ preferences: normalizePreferences(preferences) }),
  defaultValue: () => ({ ...DEFAULT_PREFERENCES }),
}

export function readStoredPreferences(
  storage: StorageLike | null = defaultStorage(),
): Preferences {
  return readVersionedStore(preferencesStore, storage)
}

export function saveStoredPreferences(
  preferences: Preferences,
  storage: StorageLike | null = defaultStorage(),
): void {
  writeVersionedStore(preferencesStore, preferences, storage)
}
