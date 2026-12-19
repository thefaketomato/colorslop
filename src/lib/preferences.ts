import { PALETTE_LIMITS, PREFERENCES_STORAGE_KEY } from '../config'
import { isHarmonyMode, isMoodMode, type HarmonyMode, type MoodMode } from './harmonies'
import type { StorageLike } from './storage'

export interface GenerationPreferences {
  /** Starting palette size for fresh palettes (2–16). */
  colorCount: number
  harmony: HarmonyMode
  mood: MoodMode
}

export interface PreferencesSnapshot {
  version: 1
  preferences: GenerationPreferences
}

export const DEFAULT_PREFERENCES: Readonly<GenerationPreferences> = {
  colorCount: PALETTE_LIMITS.default,
  harmony: 'auto',
  mood: 'auto',
}

function clampColorCount(value: number): number {
  return Math.min(PALETTE_LIMITS.max, Math.max(PALETTE_LIMITS.min, Math.round(value)))
}

/** Returns a clean preference object with clamped count and valid mode values. */
export function normalizePreferences(value: GenerationPreferences): GenerationPreferences {
  return {
    colorCount: Number.isFinite(value.colorCount)
      ? clampColorCount(value.colorCount)
      : DEFAULT_PREFERENCES.colorCount,
    harmony: isHarmonyMode(value.harmony) ? value.harmony : DEFAULT_PREFERENCES.harmony,
    mood: isMoodMode(value.mood) ? value.mood : DEFAULT_PREFERENCES.mood,
  }
}

export function preferencesEqual(
  first: GenerationPreferences,
  second: GenerationPreferences,
): boolean {
  return (
    first.colorCount === second.colorCount &&
    first.harmony === second.harmony &&
    first.mood === second.mood
  )
}

/**
 * Validates a persisted preferences snapshot. Missing/corrupt/unsupported
 * snapshots fall back to 5 colors / Auto / Auto; supported snapshots sanitize
 * individual fields.
 */
export function validatePreferencesSnapshot(value: unknown): GenerationPreferences {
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
  }
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function readStoredPreferences(
  storage: StorageLike | null = defaultStorage(),
): GenerationPreferences {
  if (!storage) return { ...DEFAULT_PREFERENCES }
  try {
    const raw = storage.getItem(PREFERENCES_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_PREFERENCES }
    return validatePreferencesSnapshot(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_PREFERENCES }
  }
}

export function saveStoredPreferences(
  preferences: GenerationPreferences,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) return
  const snapshot: PreferencesSnapshot = {
    version: 1,
    preferences: normalizePreferences(preferences),
  }
  try {
    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(snapshot))
  } catch {
    // Quota or storage access failures are silently ignored.
  }
}
