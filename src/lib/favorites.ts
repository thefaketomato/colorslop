import {
  FAVORITES_LIMIT,
  FAVORITES_STORAGE_KEY,
  LEGACY_FAVORITES_STORAGE_KEY,
  PALETTE_LIMITS,
} from '../config'
import { normalizeHex } from './color'
import {
  isHarmonyMode,
  isMoodMode,
  type HarmonyMode,
  type MoodMode,
  type PaletteSettings,
} from './harmonies'
import type { StorageLike } from './storage'

export interface FavoritePalette {
  /** Stable entry id used for React keys, rename/delete/restore actions. */
  id: string
  /** Optional user-facing name; empty string shows as "Untitled palette". */
  name: string
  /** Curated lowercase-trimmed tags without leading `#`. */
  tags: string[]
  /** Uppercase six-digit hex colors in palette order. */
  colors: string[]
  harmony: HarmonyMode
  mood: MoodMode
  /** Creation time in epoch milliseconds. */
  createdAt: number
}

export interface FavoritePaletteSnapshot {
  version: 1
  entries: FavoritePalette[]
}

export interface SaveFavoriteInput {
  colors: readonly string[]
  harmony: HarmonyMode
  mood: MoodMode
  name?: string
  tags?: string | readonly string[]
  createdAt?: number
  id?: string
}

export interface UpdateFavoritePatch {
  name?: string
  tags?: string | readonly string[]
}

function createFavoriteId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `favorite-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function normalizeColors(colors: readonly string[]): string[] | null {
  if (colors.length < PALETTE_LIMITS.min || colors.length > PALETTE_LIMITS.max) return null
  const normalized: string[] = []
  for (const rawHex of colors) {
    if (typeof rawHex !== 'string') return null
    const hex = normalizeHex(rawHex)
    if (!hex) return null
    normalized.push(hex)
  }
  return normalized
}

export function normalizeFavoriteName(name: unknown): string {
  return typeof name === 'string' ? name.trim() : ''
}

/** Splits comma-separated input (or an array), trims, and dedupes case-insensitively. */
export function normalizeFavoriteTags(tags: string | readonly string[] | undefined): string[] {
  if (tags === undefined) return []
  const raw = typeof tags === 'string' ? tags.split(',') : tags
  const seen = new Set<string>()
  const normalized: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim().replace(/\s+/g, ' ')
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    normalized.push(trimmed)
  }
  return normalized
}

function tagsEqual(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((tag, index) => tag === second[index])
}

/** Whether a favorite represents the same colors and settings as the current palette. */
export function favoriteMatchesPalette(
  favorite: Pick<FavoritePalette, 'colors' | 'harmony' | 'mood'>,
  colors: readonly string[],
  settings: PaletteSettings,
): boolean {
  if (favorite.harmony !== settings.harmony || favorite.mood !== settings.mood) return false
  if (favorite.colors.length !== colors.length) return false
  for (let index = 0; index < favorite.colors.length; index += 1) {
    const normalized = normalizeHex(colors[index] ?? '')
    if (!normalized || favorite.colors[index] !== normalized) return false
  }
  return true
}

/**
 * Saves a palette to favorites (newest first, capped at FAVORITES_LIMIT).
 * If the same colors + harmony + mood already exist, the existing entry is
 * updated (name/tags when provided) instead of duplicated. Invalid palettes
 * return the input list unchanged.
 */
export function saveFavoriteEntry(
  entries: FavoritePalette[],
  input: SaveFavoriteInput,
): FavoritePalette[] {
  const colors = normalizeColors(input.colors)
  if (!colors || !isHarmonyMode(input.harmony) || !isMoodMode(input.mood)) return entries

  const existingIndex = entries.findIndex(
    (entry) =>
      entry.harmony === input.harmony &&
      entry.mood === input.mood &&
      entry.colors.length === colors.length &&
      entry.colors.every((hex, index) => hex === colors[index]),
  )

  if (existingIndex >= 0) {
    const existing = entries[existingIndex]
    const nextName = input.name !== undefined ? normalizeFavoriteName(input.name) : existing.name
    const nextTags =
      input.tags !== undefined ? normalizeFavoriteTags(input.tags) : existing.tags
    if (nextName === existing.name && tagsEqual(nextTags, existing.tags)) return entries
    return entries.map((entry, index) =>
      index === existingIndex ? { ...entry, name: nextName, tags: nextTags } : entry,
    )
  }

  const createdAt =
    typeof input.createdAt === 'number' && Number.isFinite(input.createdAt)
      ? input.createdAt
      : Date.now()
  let id = input.id ?? createFavoriteId()
  if (entries.some((entry) => entry.id === id)) id = createFavoriteId()
  const favorite: FavoritePalette = {
    id,
    name: normalizeFavoriteName(input.name),
    tags: normalizeFavoriteTags(input.tags),
    colors,
    harmony: input.harmony,
    mood: input.mood,
    createdAt,
  }
  return [favorite, ...entries].slice(0, FAVORITES_LIMIT)
}

/** Updates a favorite's name and/or tags without changing palette data. */
export function updateFavoriteEntry(
  entries: FavoritePalette[],
  id: string,
  patch: UpdateFavoritePatch,
): FavoritePalette[] {
  const index = entries.findIndex((entry) => entry.id === id)
  if (index < 0) return entries
  const existing = entries[index]
  const nextName = patch.name !== undefined ? normalizeFavoriteName(patch.name) : existing.name
  const nextTags =
    patch.tags !== undefined ? normalizeFavoriteTags(patch.tags) : existing.tags
  if (nextName === existing.name && tagsEqual(nextTags, existing.tags)) return entries
  return entries.map((entry, entryIndex) =>
    entryIndex === index ? { ...entry, name: nextName, tags: nextTags } : entry,
  )
}

/** Removes one favorite without touching the current palette or history. */
export function deleteFavoriteEntry(
  entries: FavoritePalette[],
  id: string,
): FavoritePalette[] {
  const next = entries.filter((entry) => entry.id !== id)
  return next.length === entries.length ? entries : next
}

/**
 * Filters favorites by a case-insensitive query. Every whitespace-separated
 * token must match something in the name, tags (with or without `#`), hex
 * colors, harmony id, or mood id.
 */
export function filterFavoriteEntries(
  entries: readonly FavoritePalette[],
  query: string,
): FavoritePalette[] {
  const tokens = query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (tokens.length === 0) return entries.slice()
  return entries.filter((entry) => {
    const haystack = [
      entry.name,
      entry.harmony,
      entry.mood,
      ...entry.tags,
      ...entry.tags.map((tag) => `#${tag}`),
      ...entry.colors,
    ]
      .join(' ')
      .toLowerCase()
    return tokens.every((token) => haystack.includes(token))
  })
}

function sameFavoritePalette(
  first: Pick<FavoritePalette, 'colors' | 'harmony' | 'mood'>,
  second: Pick<FavoritePalette, 'colors' | 'harmony' | 'mood'>,
): boolean {
  return (
    first.harmony === second.harmony &&
    first.mood === second.mood &&
    first.colors.length === second.colors.length &&
    first.colors.every((hex, index) => hex === second.colors[index])
  )
}

/** Counts how imported favorites would merge before the storage cap is applied. */
export function summarizeFavoriteMerge(
  existing: readonly FavoritePalette[],
  imported: readonly FavoritePalette[],
): { added: number; duplicates: number } {
  const known = [...existing]
  let added = 0
  let duplicates = 0
  for (const rawItem of imported) {
    const item = validateFavorite(rawItem)
    if (!item) continue
    if (
      known.some((entry) => entry.id === item.id) ||
      known.some((entry) => sameFavoritePalette(entry, item))
    ) {
      duplicates += 1
      continue
    }
    known.push(item)
    added += 1
  }
  return { added, duplicates }
}

/** Merges imported favorites with existing ones, skipping duplicate ids/palettes. */
export function mergeFavoriteEntries(
  existing: readonly FavoritePalette[],
  imported: readonly FavoritePalette[],
): FavoritePalette[] {
  const merged: FavoritePalette[] = [...existing]
  for (const rawItem of imported) {
    const item = validateFavorite(rawItem)
    if (!item) continue
    if (
      merged.some((entry) => entry.id === item.id) ||
      merged.some((entry) => sameFavoritePalette(entry, item))
    ) {
      continue
    }
    merged.push(item)
  }
  return merged
    .slice()
    .sort((first, second) => second.createdAt - first.createdAt)
    .slice(0, FAVORITES_LIMIT)
}

export function serializeFavorites(entries: readonly FavoritePalette[]): string {
  const snapshot: FavoritePaletteSnapshot = {
    version: 1,
    entries: entries.slice(0, FAVORITES_LIMIT),
  }
  return JSON.stringify(snapshot, null, 2)
}

function validateFavorite(value: unknown): FavoritePalette | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id.length === 0) return null
  if (!Array.isArray(record.colors)) return null
  const colors = normalizeColors(record.colors as string[])
  if (!colors) return null
  if (!isHarmonyMode(record.harmony) || !isMoodMode(record.mood)) return null
  if (
    typeof record.createdAt !== 'number' ||
    !Number.isFinite(record.createdAt) ||
    record.createdAt < 0
  ) {
    return null
  }
  if (record.name !== undefined && typeof record.name !== 'string') return null
  if (record.tags !== undefined && !Array.isArray(record.tags)) return null
  const name = normalizeFavoriteName(record.name)
  const rawTags = Array.isArray(record.tags) ? (record.tags as string[]) : []
  return {
    id: record.id,
    name,
    tags: normalizeFavoriteTags(rawTags),
    colors,
    harmony: record.harmony,
    mood: record.mood,
    createdAt: record.createdAt,
  }
}

/**
 * Validates a persisted favorites snapshot. Invalid entries and duplicate ids
 * are skipped; colors/tags/names are normalized and the list is capped.
 */
export function validateFavoritesSnapshot(value: unknown): FavoritePalette[] {
  if (typeof value !== 'object' || value === null) return []
  const snapshot = value as Record<string, unknown>
  if (snapshot.version !== 1 || !Array.isArray(snapshot.entries)) return []

  const entries: FavoritePalette[] = []
  const seenIds = new Set<string>()
  for (const item of snapshot.entries) {
    const favorite = validateFavorite(item)
    if (!favorite || seenIds.has(favorite.id)) continue
    seenIds.add(favorite.id)
    entries.push(favorite)
    if (entries.length >= FAVORITES_LIMIT) break
  }
  return entries
}

export type ParseFavoritesResult =
  | { ok: true; entries: FavoritePalette[] }
  | { ok: false; error: string }

export function parseFavoritesJson(raw: string): ParseFavoritesResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'Invalid JSON file.' }
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    (parsed as Record<string, unknown>).version !== 1 ||
    !Array.isArray((parsed as Record<string, unknown>).entries)
  ) {
    return { ok: false, error: 'Unsupported favorites file.' }
  }
  return { ok: true, entries: validateFavoritesSnapshot(parsed) }
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function readStoredFavorites(
  storage: StorageLike | null = defaultStorage(),
): FavoritePalette[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(FAVORITES_STORAGE_KEY)
    if (raw) return validateFavoritesSnapshot(JSON.parse(raw))
    const legacyRaw = storage.getItem(LEGACY_FAVORITES_STORAGE_KEY)
    if (!legacyRaw) return []
    const entries = validateFavoritesSnapshot(JSON.parse(legacyRaw))
    if (entries.length > 0) saveStoredFavorites(entries, storage)
    return entries
  } catch {
    return []
  }
}

export function saveStoredFavorites(
  entries: readonly FavoritePalette[],
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) return
  const snapshot: FavoritePaletteSnapshot = {
    version: 1,
    entries: entries.slice(0, FAVORITES_LIMIT),
  }
  try {
    storage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(snapshot))
  } catch {
    // Quota or storage access failures are silently ignored.
  }
}
