import { HISTORY_LIMIT, PALETTE_LIMITS } from '../config'
import { normalizeHex } from './color'
import { generatePalette } from './generator'
import { DEFAULT_SETTINGS, isHarmonyMode, isMoodMode, type PaletteSettings } from './harmonies'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  type GenerationPreferences,
} from './preferences'
import type { PaletteSnapshot } from './storage'

export interface Swatch {
  id: string
  hex: string
  locked: boolean
}

export interface PaletteHistoryEntry {
  swatches: Swatch[]
  settings: PaletteSettings
}

export interface PaletteState {
  swatches: Swatch[]
  settings: PaletteSettings
  /** Snapshots of previous palettes (colors, locks and settings) for undo. */
  history: PaletteHistoryEntry[]
  /** Snapshots of undone palettes, most recent last, for redo. */
  future: PaletteHistoryEntry[]
}

export function createSwatchId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `swatch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function newSwatch(hex: string, locked = false): Swatch {
  return { id: createSwatchId(), hex, locked }
}

export function settingsEqual(first: PaletteSettings, second: PaletteSettings): boolean {
  return first.harmony === second.harmony && first.mood === second.mood
}

interface InitialSwatchOptions {
  urlColors: string[] | null
  saved: PaletteSnapshot | null
  preferences?: GenerationPreferences
  random?: () => number
}

/**
 * Load priority:
 * 1. A valid URL palette
 * 2. The last locally saved palette
 * 3. A freshly generated default-sized palette
 *
 * When the URL palette matches the saved colors (which is the normal state
 * after the app syncs the address bar), saved locks are kept across reloads.
 * A *different* shared palette always opens unlocked.
 */
export function createInitialSwatches({
  urlColors,
  saved,
  preferences = DEFAULT_PREFERENCES,
  random = Math.random,
}: InitialSwatchOptions): Swatch[] {
  if (urlColors) {
    const matchesSaved =
      saved !== null &&
      urlColors.length === saved.colors.length &&
      urlColors.every((hex, index) => hex === saved.colors[index])

    return urlColors.map((hex, index) =>
      newSwatch(hex, matchesSaved ? saved.locked[index] === true : false),
    )
  }

  if (saved) {
    return saved.colors.map((hex, index) => newSwatch(hex, saved.locked[index] === true))
  }

  const initial = normalizePreferences(preferences)
  const placeholders = Array.from({ length: initial.colorCount }, () => ({
    hex: '#000000',
    locked: false,
  }))
  const generated = generatePalette({
    swatches: placeholders,
    harmony: initial.harmony,
    mood: initial.mood,
    random,
  })
  return generated.colors.map((hex) => newSwatch(hex))
}

export interface InitialStateOptions extends InitialSwatchOptions {
  /** Harmony/mood decoded from the URL. Only used when `urlColors` is present. */
  urlSettings?: PaletteSettings
}

export function createInitialState({
  urlColors,
  urlSettings,
  saved,
  preferences = DEFAULT_PREFERENCES,
  random = Math.random,
}: InitialStateOptions): PaletteState {
  const swatches = createInitialSwatches({ urlColors, saved, preferences, random })

  let settings: PaletteSettings
  if (urlColors) {
    settings = urlSettings ? { ...urlSettings } : { ...DEFAULT_SETTINGS }
  } else if (saved) {
    settings = { harmony: saved.harmony, mood: saved.mood }
  } else {
    const initial = normalizePreferences(preferences)
    settings = { harmony: initial.harmony, mood: initial.mood }
  }

  return { swatches, settings, history: [], future: [] }
}

export type PaletteAction =
  | { type: 'generate'; candidates: string[] }
  | { type: 'applySettings'; settings: PaletteSettings; candidates: string[] | null }
  | { type: 'applyExtraction'; extracted: string[]; targetCount: number }
  | { type: 'setColor'; id: string; hex: string }
  | { type: 'applyAdjustments'; colors: string[] }
  | { type: 'restoreHistory'; colors: string[]; settings: PaletteSettings }
  | { type: 'toggleLock'; id: string }
  | { type: 'addColor'; hex: string }
  | { type: 'removeColor'; id: string }
  | { type: 'reorder'; fromIndex: number; toIndex: number }
  | { type: 'undo' }
  | { type: 'redo' }

function cloneSwatches(swatches: Swatch[]): Swatch[] {
  return swatches.map((swatch) => ({ ...swatch }))
}

function snapshotState(state: PaletteState): PaletteHistoryEntry {
  return {
    swatches: cloneSwatches(state.swatches),
    settings: { ...state.settings },
  }
}

function pushSnapshot(
  stack: PaletteHistoryEntry[],
  entry: PaletteHistoryEntry,
): PaletteHistoryEntry[] {
  return [...stack.slice(-(HISTORY_LIMIT - 1)), entry]
}

/** Records the current state for undo and invalidates any redo branch. */
function withSnapshot(state: PaletteState): Pick<PaletteState, 'history' | 'future'> {
  return {
    history: pushSnapshot(state.history, snapshotState(state)),
    future: [],
  }
}

function restoreSnapshot(
  state: PaletteState,
  snapshot: PaletteHistoryEntry,
): Pick<PaletteState, 'swatches' | 'settings'> {
  // Locks are deliberate user intent: keep the current lock state for
  // swatches that still exist, and fall back to the snapshot for swatches
  // that are being restored. Colors and settings come from the snapshot.
  const currentLocks = new Map(state.swatches.map((swatch) => [swatch.id, swatch.locked]))
  return {
    swatches: snapshot.swatches.map((swatch) => ({
      ...swatch,
      locked: currentLocks.get(swatch.id) ?? swatch.locked,
    })),
    settings: { ...snapshot.settings },
  }
}

function applyCandidates(swatches: Swatch[], candidates: readonly string[]): Swatch[] {
  return swatches.map((swatch, index) =>
    swatch.locked ? swatch : { ...swatch, hex: candidates[index] ?? swatch.hex },
  )
}

export interface ExtractedSlot {
  hex: string
  locked: boolean
  source: 'locked' | 'extracted'
  /** Index in the pre-extraction palette, or null for appended swatches. */
  originalIndex: number | null
}

/**
 * Arranges extracted image colors into the final palette:
 * - `targetCount` is the final palette size (including locked swatches).
 * - At least one slot must come from the image (`targetCount > lockedCount`).
 * - If shrinking, the rightmost unlocked swatches are removed first.
 * - Remaining unlocked slots are replaced left-to-right in dominance order;
 *   any extra colors are appended. Locked swatches never move or change.
 *
 * The preview and reducer both call this helper so they cannot disagree.
 * Returns an empty array for impossible requests.
 */
export function arrangeExtraction(
  current: readonly Pick<Swatch, 'hex' | 'locked'>[],
  extractedColors: readonly string[],
  targetCount: number,
): ExtractedSlot[] {
  if (
    !Number.isInteger(targetCount) ||
    targetCount < PALETTE_LIMITS.min ||
    targetCount > PALETTE_LIMITS.max
  ) {
    return []
  }

  const lockedCount = current.reduce((count, swatch) => count + (swatch.locked ? 1 : 0), 0)
  if (lockedCount >= targetCount) return []
  const needed = targetCount - lockedCount
  if (extractedColors.length < needed) return []

  const slots: Array<{ hex: string; locked: boolean; originalIndex: number | null }> = current.map(
    (swatch, index) => ({ hex: swatch.hex, locked: swatch.locked, originalIndex: index }),
  )

  while (slots.length > targetCount) {
    let removeAt = -1
    for (let index = slots.length - 1; index >= 0; index -= 1) {
      if (!slots[index].locked) {
        removeAt = index
        break
      }
    }
    if (removeAt === -1) return []
    slots.splice(removeAt, 1)
  }

  let nextExtracted = 0
  for (const slot of slots) {
    if (!slot.locked) {
      slot.hex = extractedColors[nextExtracted]
      nextExtracted += 1
    }
  }

  while (slots.length < targetCount) {
    slots.push({
      hex: extractedColors[nextExtracted],
      locked: false,
      originalIndex: null,
    })
    nextExtracted += 1
  }

  return slots.map((slot) => ({
    hex: slot.hex,
    locked: slot.locked,
    source: slot.locked ? 'locked' : 'extracted',
    originalIndex: slot.originalIndex,
  }))
}

export function paletteReducer(state: PaletteState, action: PaletteAction): PaletteState {
  switch (action.type) {
    case 'generate': {
      if (state.swatches.every((swatch) => swatch.locked)) return state

      const swatches = applyCandidates(state.swatches, action.candidates)
      const changed = swatches.some((swatch, index) => swatch.hex !== state.swatches[index].hex)
      if (!changed) return state

      return { ...state, swatches, ...withSnapshot(state) }
    }

    case 'applySettings': {
      if (settingsEqual(state.settings, action.settings)) return state

      // With no unlocked colors, or when the caller has no regenerated
      // candidates, only the settings change and no undo entry is created.
      if (!action.candidates || state.swatches.every((swatch) => swatch.locked)) {
        return { ...state, settings: { ...action.settings }, future: [] }
      }

      return {
        swatches: applyCandidates(state.swatches, action.candidates),
        settings: { ...action.settings },
        ...withSnapshot(state),
      }
    }

    case 'applyExtraction': {
      if (state.swatches.every((swatch) => swatch.locked)) return state

      const extracted: string[] = []
      for (const rawHex of action.extracted) {
        const hex = normalizeHex(rawHex)
        if (!hex) return state
        extracted.push(hex)
      }

      const slots = arrangeExtraction(state.swatches, extracted, action.targetCount)
      if (slots.length === 0) return state

      const swatches = slots.map((slot) => {
        if (slot.originalIndex === null) return newSwatch(slot.hex)
        const original = state.swatches[slot.originalIndex]
        return slot.locked ? original : { ...original, hex: slot.hex, locked: false }
      })

      const unchanged =
        swatches.length === state.swatches.length &&
        swatches.every(
          (swatch, index) =>
            swatch.hex === state.swatches[index].hex &&
            swatch.locked === state.swatches[index].locked,
        )
      if (unchanged) return state

      return { ...state, swatches, ...withSnapshot(state) }
    }

    case 'setColor': {
      const current = state.swatches.find((swatch) => swatch.id === action.id)
      if (!current || current.hex === action.hex) return state

      return {
        ...state,
        swatches: state.swatches.map((swatch) =>
          swatch.id === action.id ? { ...swatch, hex: action.hex } : swatch,
        ),
        ...withSnapshot(state),
      }
    }

    case 'applyAdjustments': {
      if (action.colors.length !== state.swatches.length) return state

      const nextColors: string[] = []
      for (const rawHex of action.colors) {
        const hex = normalizeHex(rawHex)
        if (!hex) return state
        nextColors.push(hex)
      }

      let changed = false
      const swatches = state.swatches.map((swatch, index) => {
        if (swatch.locked || nextColors[index] === swatch.hex) return swatch
        changed = true
        return { ...swatch, hex: nextColors[index] }
      })
      if (!changed) return state

      return { ...state, swatches, ...withSnapshot(state) }
    }

    case 'restoreHistory': {
      if (
        action.colors.length < PALETTE_LIMITS.min ||
        action.colors.length > PALETTE_LIMITS.max ||
        !isHarmonyMode(action.settings.harmony) ||
        !isMoodMode(action.settings.mood)
      ) {
        return state
      }

      const colors: string[] = []
      for (const rawHex of action.colors) {
        const hex = normalizeHex(rawHex)
        if (!hex) return state
        colors.push(hex)
      }

      const currentColors = state.swatches.map((swatch) => swatch.hex)
      const samePalette =
        currentColors.length === colors.length &&
        currentColors.every((hex, index) => hex === colors[index]) &&
        settingsEqual(state.settings, action.settings)
      if (samePalette && state.swatches.every((swatch) => !swatch.locked)) return state

      // Restoring from durable history intentionally resets locks and creates
      // fresh swatch ids, so undoing the restore brings back the previous
      // swatches (and their snapshot lock flags) cleanly.
      const swatches = colors.map((hex) => newSwatch(hex))
      return {
        swatches,
        settings: { ...action.settings },
        ...withSnapshot(state),
      }
    }

    case 'toggleLock': {
      return {
        ...state,
        swatches: state.swatches.map((swatch) =>
          swatch.id === action.id ? { ...swatch, locked: !swatch.locked } : swatch,
        ),
      }
    }

    case 'addColor': {
      if (state.swatches.length >= PALETTE_LIMITS.max) return state
      return {
        ...state,
        swatches: [...state.swatches, newSwatch(action.hex)],
        ...withSnapshot(state),
      }
    }

    case 'removeColor': {
      if (state.swatches.length <= PALETTE_LIMITS.min) return state
      if (!state.swatches.some((swatch) => swatch.id === action.id)) return state

      return {
        ...state,
        swatches: state.swatches.filter((swatch) => swatch.id !== action.id),
        ...withSnapshot(state),
      }
    }

    case 'reorder': {
      const { fromIndex, toIndex } = action
      const count = state.swatches.length
      if (
        !Number.isInteger(fromIndex) ||
        !Number.isInteger(toIndex) ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= count ||
        toIndex >= count ||
        fromIndex === toIndex
      ) {
        return state
      }

      const swatches = [...state.swatches]
      const [moved] = swatches.splice(fromIndex, 1)
      if (!moved) return state
      swatches.splice(toIndex, 0, moved)
      return { ...state, swatches, ...withSnapshot(state) }
    }

    case 'undo': {
      const previous = state.history[state.history.length - 1]
      if (!previous) return state

      return {
        ...restoreSnapshot(state, previous),
        history: state.history.slice(0, -1),
        future: pushSnapshot(state.future, snapshotState(state)),
      }
    }

    case 'redo': {
      const next = state.future[state.future.length - 1]
      if (!next) return state

      return {
        ...restoreSnapshot(state, next),
        history: pushSnapshot(state.history, snapshotState(state)),
        future: state.future.slice(0, -1),
      }
    }

    default:
      return state
  }
}
