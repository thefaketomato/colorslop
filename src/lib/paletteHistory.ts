import {
  HISTORY_STORAGE_KEY,
  LEGACY_HISTORY_STORAGE_KEY,
  PALETTE_HISTORY_LIMIT,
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

export interface PaletteHistoryRecord {
  /** Stable entry id used for React keys and delete/select actions. */
  id: string
  /** Uppercase six-digit hex colors in palette order. */
  colors: string[]
  harmony: HarmonyMode
  mood: MoodMode
  /** Creation time in epoch milliseconds. */
  createdAt: number
}

export interface PaletteHistorySnapshot {
  version: 1
  entries: PaletteHistoryRecord[]
}

export interface RecordHistoryInput {
  colors: readonly string[]
  harmony: HarmonyMode
  mood: MoodMode
  createdAt?: number
  id?: string
}

function createHistoryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `history-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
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

/** Whether a history entry represents the same colors and settings as the palette. */
export function historyRecordMatchesPalette(
  record: Pick<PaletteHistoryRecord, 'colors' | 'harmony' | 'mood'>,
  colors: readonly string[],
  settings: PaletteSettings,
): boolean {
  if (record.harmony !== settings.harmony || record.mood !== settings.mood) return false
  if (record.colors.length !== colors.length) return false
  for (let index = 0; index < record.colors.length; index += 1) {
    const normalized = normalizeHex(colors[index] ?? '')
    if (!normalized || record.colors[index] !== normalized) return false
  }
  return true
}

/**
 * Adds a committed palette as the newest history entry.
 * - Colors are normalized to uppercase `#RRGGBB`.
 * - Invalid palettes are ignored (returns the input array unchanged).
 * - Consecutive duplicates (same colors + harmony + mood as the newest entry)
 *   are not recorded again and keep the existing newest entry/timestamp.
 * - The list is newest-first and capped at `PALETTE_HISTORY_LIMIT`.
 */
export function recordHistoryEntry(
  entries: PaletteHistoryRecord[],
  input: RecordHistoryInput,
): PaletteHistoryRecord[] {
  const colors = normalizeColors(input.colors)
  if (!colors || !isHarmonyMode(input.harmony) || !isMoodMode(input.mood)) return entries

  const newest = entries[0]
  if (
    newest &&
    newest.harmony === input.harmony &&
    newest.mood === input.mood &&
    newest.colors.length === colors.length &&
    newest.colors.every((hex, index) => hex === colors[index])
  ) {
    return entries
  }

  const createdAt =
    typeof input.createdAt === 'number' && Number.isFinite(input.createdAt)
      ? input.createdAt
      : Date.now()
  const record: PaletteHistoryRecord = {
    id: input.id ?? createHistoryId(),
    colors,
    harmony: input.harmony,
    mood: input.mood,
    createdAt,
  }
  return [record, ...entries].slice(0, PALETTE_HISTORY_LIMIT)
}

/** Removes one entry without touching the rest of the list. */
export function deleteHistoryEntry(
  entries: PaletteHistoryRecord[],
  id: string,
): PaletteHistoryRecord[] {
  const next = entries.filter((entry) => entry.id !== id)
  return next.length === entries.length ? entries : next
}

/** Empty history list for Clear all. */
export function clearHistoryEntries(): PaletteHistoryRecord[] {
  return []
}

export function formatHistoryAbsoluteTime(timestamp: number): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return 'Unknown time'
  try {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date)
  } catch {
    return date.toISOString()
  }
}

export function formatHistoryIsoTime(timestamp: number): string {
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString()
}

export function formatRelativeHistoryTime(timestamp: number, now: number): string {
  const diffMs = Math.max(0, now - timestamp)
  const seconds = Math.floor(diffMs / 1000)
  if (seconds < 45) return 'Just now'
  const minutes = Math.max(1, Math.round(seconds / 60))
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.max(1, Math.round(minutes / 60))
  if (hours < 24) return `${hours} hr ago`
  const days = Math.max(1, Math.round(hours / 24))
  if (days < 7) return `${days} ${days === 1 ? 'day' : 'days'} ago`
  if (days < 30) {
    const weeks = Math.max(1, Math.round(days / 7))
    return `${weeks} wk ago`
  }
  if (days < 365) {
    const months = Math.max(1, Math.round(days / 30))
    return `${months} mo ago`
  }
  const years = Math.max(1, Math.round(days / 365))
  return `${years} ${years === 1 ? 'yr' : 'yrs'} ago`
}

function validateHistoryRecord(value: unknown): PaletteHistoryRecord | null {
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
  return {
    id: record.id,
    colors,
    harmony: record.harmony,
    mood: record.mood,
    createdAt: record.createdAt,
  }
}

function collectHistorySnapshot(value: unknown): {
  entries: PaletteHistoryRecord[]
  skipped: number
} | null {
  if (typeof value !== 'object' || value === null) return null
  const snapshot = value as Record<string, unknown>
  if (snapshot.version !== 1 || !Array.isArray(snapshot.entries)) return null

  const entries: PaletteHistoryRecord[] = []
  const seenIds = new Set<string>()
  for (const item of snapshot.entries) {
    const record = validateHistoryRecord(item)
    if (!record || seenIds.has(record.id)) continue
    seenIds.add(record.id)
    entries.push(record)
    if (entries.length >= PALETTE_HISTORY_LIMIT) break
  }
  return { entries, skipped: snapshot.entries.length - entries.length }
}

/**
 * Validates a persisted history snapshot. Malformed JSON, wrong versions,
 * invalid entries, and oversized lists are handled safely; valid entries are
 * kept newest-first up to the cap.
 */
export function validateHistorySnapshot(value: unknown): PaletteHistoryRecord[] {
  return collectHistorySnapshot(value)?.entries ?? []
}

export type ParseHistoryResult =
  | { ok: true; entries: PaletteHistoryRecord[]; skipped: number }
  | { ok: false; error: string }

/** Parses an already-parsed history snapshot object with validation counts. */
export function parseHistorySnapshot(value: unknown): ParseHistoryResult {
  const collected = collectHistorySnapshot(value)
  if (!collected) return { ok: false, error: 'Unsupported history file.' }
  return { ok: true, entries: collected.entries, skipped: collected.skipped }
}

/** Parses a standalone history JSON file (`{ version: 1, entries }`). */
export function parseHistoryJson(raw: string): ParseHistoryResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'Invalid JSON file.' }
  }
  return parseHistorySnapshot(parsed)
}

export function serializeHistory(entries: readonly PaletteHistoryRecord[]): string {
  const snapshot: PaletteHistorySnapshot = {
    version: 1,
    entries: entries.slice(0, PALETTE_HISTORY_LIMIT),
  }
  return JSON.stringify(snapshot, null, 2)
}

function recordsDuplicateContent(
  first: PaletteHistoryRecord,
  second: PaletteHistoryRecord,
): boolean {
  return (
    first.harmony === second.harmony &&
    first.mood === second.mood &&
    first.createdAt === second.createdAt &&
    first.colors.length === second.colors.length &&
    first.colors.every((hex, index) => hex === second.colors[index])
  )
}

/** Counts how imported history entries would merge before the storage cap is applied. */
export function summarizeHistoryMerge(
  existing: readonly PaletteHistoryRecord[],
  imported: readonly PaletteHistoryRecord[],
): { added: number; duplicates: number } {
  const known = [...existing]
  let added = 0
  let duplicates = 0
  for (const rawItem of imported) {
    const item = validateHistoryRecord(rawItem)
    if (!item) continue
    if (
      known.some((entry) => entry.id === item.id) ||
      known.some((entry) => recordsDuplicateContent(entry, item))
    ) {
      duplicates += 1
      continue
    }
    known.push(item)
    added += 1
  }
  return { added, duplicates }
}

/**
 * Merges imported history entries with existing ones. Duplicate ids and exact
 * duplicate records are skipped; the result is newest-first and capped.
 */
export function mergeHistoryEntries(
  existing: readonly PaletteHistoryRecord[],
  imported: readonly PaletteHistoryRecord[],
): PaletteHistoryRecord[] {
  const merged: PaletteHistoryRecord[] = [...existing]
  for (const rawItem of imported) {
    const item = validateHistoryRecord(rawItem)
    if (!item) continue
    if (
      merged.some((entry) => entry.id === item.id) ||
      merged.some((entry) => recordsDuplicateContent(entry, item))
    ) {
      continue
    }
    merged.push(item)
  }
  return merged
    .slice()
    .sort((first, second) => second.createdAt - first.createdAt)
    .slice(0, PALETTE_HISTORY_LIMIT)
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function readStoredHistory(
  storage: StorageLike | null = defaultStorage(),
): PaletteHistoryRecord[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(HISTORY_STORAGE_KEY)
    if (raw) return validateHistorySnapshot(JSON.parse(raw))
    const legacyRaw = storage.getItem(LEGACY_HISTORY_STORAGE_KEY)
    if (!legacyRaw) return []
    const entries = validateHistorySnapshot(JSON.parse(legacyRaw))
    if (entries.length > 0) saveStoredHistory(entries, storage)
    return entries
  } catch {
    return []
  }
}

export function saveStoredHistory(
  entries: readonly PaletteHistoryRecord[],
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) return
  const snapshot: PaletteHistorySnapshot = {
    version: 1,
    entries: entries.slice(0, PALETTE_HISTORY_LIMIT),
  }
  try {
    storage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(snapshot))
  } catch {
    // Quota or storage access failures are silently ignored.
  }
}
