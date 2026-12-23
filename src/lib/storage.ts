import { LEGACY_PALETTE_STORAGE_KEY, PALETTE_LIMITS, STORAGE_KEY } from '../config'
import { isValidAnchorIndex } from './anchor'
import { normalizeHex } from './color'
import { isHarmonyMode, isMoodMode, type HarmonyMode, type MoodMode } from './harmonies'

export interface PaletteSnapshot {
  colors: string[]
  locked: boolean[]
  harmony: HarmonyMode
  mood: MoodMode
  /** Explicit harmony anchor row (0-based), or null for Automatic. */
  anchorIndex: number | null
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/**
 * Validates unknown parsed JSON and returns a clean snapshot (or null).
 * Older snapshots without harmony/mood load as `auto` for both, and missing
 * or out-of-range anchors load as Automatic.
 */
export function validateSnapshot(value: unknown): PaletteSnapshot | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.colors)) return null
  if (record.colors.length < PALETTE_LIMITS.min || record.colors.length > PALETTE_LIMITS.max) {
    return null
  }

  const colors: string[] = []
  for (const item of record.colors) {
    if (typeof item !== 'string') return null
    const normalized = normalizeHex(item)
    if (!normalized) return null
    colors.push(normalized)
  }

  const hasValidLocks =
    Array.isArray(record.locked) &&
    record.locked.length === colors.length &&
    record.locked.every((locked) => typeof locked === 'boolean')

  const anchorIndex = isValidAnchorIndex(record.anchorIndex, colors.length)
    ? record.anchorIndex
    : null

  return {
    colors,
    locked: hasValidLocks
      ? (record.locked as boolean[]).map((locked) => locked === true)
      : colors.map(() => false),
    harmony: isHarmonyMode(record.harmony) ? record.harmony : 'auto',
    mood: isMoodMode(record.mood) ? record.mood : 'auto',
    anchorIndex,
  }
}

export function readStoredPalette(storage: StorageLike | null = defaultStorage()): PaletteSnapshot | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (raw) return validateSnapshot(JSON.parse(raw))
    const legacyRaw = storage.getItem(LEGACY_PALETTE_STORAGE_KEY)
    if (!legacyRaw) return null
    const snapshot = validateSnapshot(JSON.parse(legacyRaw))
    if (snapshot) saveStoredPalette(snapshot, storage)
    return snapshot
  } catch {
    return null
  }
}

export function saveStoredPalette(
  snapshot: PaletteSnapshot,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) return
  try {
    const anchorIndex = isValidAnchorIndex(snapshot.anchorIndex, snapshot.colors.length)
      ? snapshot.anchorIndex
      : null
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        colors: snapshot.colors,
        locked: snapshot.locked,
        harmony: snapshot.harmony,
        mood: snapshot.mood,
        anchorIndex,
      }),
    )
  } catch {
    // Storage may be unavailable (private mode, quota); persistence is optional.
  }
}
