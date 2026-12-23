import { PALETTE_LIMITS } from '../config'
import { isValidAnchorIndex } from './anchor'
import { normalizeHex } from './color'
import { isHarmonyMode, isMoodMode, type HarmonyMode, type MoodMode } from './harmonies'
import {
  defaultStorage,
  readVersionedStore,
  writeVersionedStore,
  type StorageLike,
  type VersionedStore,
} from './persistence'

export type { StorageLike } from './persistence'

export interface PaletteSnapshot {
  colors: string[]
  locked: boolean[]
  harmony: HarmonyMode
  mood: MoodMode
  /** Explicit harmony anchor row (0-based), or null for Automatic. */
  anchorIndex: number | null
}

/**
 * Validates unknown parsed JSON and returns a clean snapshot (or null).
 * Older v1 snapshots without harmony/mood load as `auto` for both, and
 * missing or out-of-range anchors load as Automatic.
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

const paletteStore: VersionedStore<PaletteSnapshot | null> = {
  name: 'palette',
  currentVersion: 1,
  allowMissingVersion: true,
  validate: (fields) => validateSnapshot(fields),
  serialize: (snapshot) => {
    if (!snapshot) return {}
    return {
      colors: snapshot.colors,
      locked: snapshot.locked,
      harmony: snapshot.harmony,
      mood: snapshot.mood,
      anchorIndex: isValidAnchorIndex(snapshot.anchorIndex, snapshot.colors.length)
        ? snapshot.anchorIndex
        : null,
    }
  },
  defaultValue: () => null,
}

export function readStoredPalette(
  storage: StorageLike | null = defaultStorage(),
): PaletteSnapshot | null {
  return readVersionedStore(paletteStore, storage)
}

export function saveStoredPalette(
  snapshot: PaletteSnapshot,
  storage: StorageLike | null = defaultStorage(),
): void {
  writeVersionedStore(paletteStore, snapshot, storage)
}
