import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { HISTORY_STORAGE_KEY, PALETTE_LIMITS, STORAGE_KEY } from '../config'
import {
  resolveAdjustedSwatches,
  type AdjustmentOffsets,
  type SwatchAdjustmentOverrides,
} from '../lib/adjustments'
import {
  isChromaticHex,
  isValidAnchorIndex,
  resolveHarmonyAnchor,
} from '../lib/anchor'
import { normalizeHex } from '../lib/color'
import { simulateSwatches, type ColorVisionMode } from '../lib/colorVision'
import type { FavoritePalette } from '../lib/favorites'
import { generateAdditionalColor, generatePalette } from '../lib/generator'
import {
  isHarmonyMode,
  isMoodMode,
  type HarmonyMode,
  type MoodMode,
  type PaletteSettings,
} from '../lib/harmonies'
import {
  clearHistoryEntries,
  deleteHistoryEntry as removeHistoryEntry,
  mergeHistoryEntries,
  readStoredHistory,
  recordHistoryEntry,
  saveStoredHistory,
  type PaletteHistoryRecord,
} from '../lib/paletteHistory'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  type GenerationPreferences,
} from '../lib/preferences'
import { isRelevantStorageEvent } from '../lib/persistence'
import {
  arrangeExtraction,
  createInitialState,
  paletteReducer,
  settingsEqual,
  type Swatch,
} from '../lib/paletteState'
import {
  readStoredPalette,
  saveStoredPalette,
  type PaletteSnapshot,
} from '../lib/storage'
import {
  parseAnchorParam,
  parsePaletteParams,
  parseSettingsParams,
  syncPaletteToUrl,
} from '../lib/urlState'

/** Outcome of choosing a harmony or mood from a picker. */
export type SettingsApplyResult = 'unchanged' | 'locked' | 'regenerated'

function paletteSnapshotFromState(
  swatches: readonly Swatch[],
  settings: PaletteSettings,
  anchorIndex: number | null,
): PaletteSnapshot {
  return {
    colors: swatches.map((swatch) => swatch.hex),
    locked: swatches.map((swatch) => swatch.locked),
    harmony: settings.harmony,
    mood: settings.mood,
    anchorIndex,
  }
}

function paletteSnapshotsEqual(first: PaletteSnapshot, second: PaletteSnapshot): boolean {
  return (
    first.harmony === second.harmony &&
    first.mood === second.mood &&
    first.anchorIndex === second.anchorIndex &&
    first.colors.length === second.colors.length &&
    first.colors.every(
      (hex, index) =>
        hex === second.colors[index] && first.locked[index] === second.locked[index],
    )
  )
}

function paletteStateMatchesSnapshot(
  swatches: readonly Swatch[],
  settings: PaletteSettings,
  anchorIndex: number | null,
  snapshot: PaletteSnapshot,
): boolean {
  return paletteSnapshotsEqual(
    paletteSnapshotFromState(swatches, settings, anchorIndex),
    snapshot,
  )
}

function historyListsEqual(
  first: readonly PaletteHistoryRecord[],
  second: readonly PaletteHistoryRecord[],
): boolean {
  if (first.length !== second.length) return false
  return first.every((entry, index) => {
    const other = second[index]
    return (
      entry.id === other.id &&
      entry.harmony === other.harmony &&
      entry.mood === other.mood &&
      entry.createdAt === other.createdAt &&
      entry.colors.length === other.colors.length &&
      entry.colors.every((hex, colorIndex) => hex === other.colors[colorIndex])
    )
  })
}

function readInitialState(preferences: GenerationPreferences) {
  if (typeof window === 'undefined') {
    return createInitialState({ urlColors: null, saved: null, preferences })
  }
  const search = window.location.search
  const urlColors = parsePaletteParams(search)
  return createInitialState({
    urlColors,
    urlSettings: parseSettingsParams(search),
    urlAnchorIndex: urlColors ? parseAnchorParam(search, urlColors.length) : null,
    saved: readStoredPalette(),
    preferences,
  })
}

export function usePalette(preferences: GenerationPreferences = DEFAULT_PREFERENCES) {
  const [state, dispatch] = useReducer(paletteReducer, preferences, readInitialState)
  const { swatches, settings, anchorIndex, history, future } = state
  const [paletteHistory, setPaletteHistory] = useState<PaletteHistoryRecord[]>(() =>
    typeof window === 'undefined' ? [] : readStoredHistory(),
  )

  // Event handlers read the latest state through a ref so callbacks stay
  // referentially stable for memoized children.
  const latestRef = useRef({ swatches, settings, anchorIndex })
  useEffect(() => {
    latestRef.current = { swatches, settings, anchorIndex }
  }, [swatches, settings, anchorIndex])

  // Keep the URL and local storage in sync with every palette/settings change.
  // Skip storage writes when the persisted snapshot already matches (e.g. after
  // adopting a storage event from another tab or reloading matching state).
  useEffect(() => {
    const snapshot = paletteSnapshotFromState(swatches, settings, anchorIndex)
    syncPaletteToUrl(snapshot.colors, settings, anchorIndex)
    const stored = readStoredPalette()
    if (!stored || !paletteSnapshotsEqual(stored, snapshot)) {
      saveStoredPalette(snapshot)
    }
  }, [swatches, settings, anchorIndex])

  // Persist durable palette history separately from the in-memory undo stack,
  // avoiding redundant writes after a history storage-event sync.
  useEffect(() => {
    const stored = readStoredHistory()
    if (!historyListsEqual(stored, paletteHistory)) {
      saveStoredHistory(paletteHistory)
    }
  }, [paletteHistory])

  // Reconcile palette and durable history changes made by other tabs. External
  // updates replace committed state without creating local undo/history
  // entries; the persistence effect above skips writing identical data back.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleStorage = (event: StorageEvent) => {
      if (!isRelevantStorageEvent(event, [STORAGE_KEY, HISTORY_STORAGE_KEY])) return

      if (event.key === STORAGE_KEY || event.key === null) {
        const snapshot = readStoredPalette()
        if (snapshot) {
          const latest = latestRef.current
          if (
            !paletteStateMatchesSnapshot(
              latest.swatches,
              latest.settings,
              latest.anchorIndex,
              snapshot,
            )
          ) {
            dispatch({
              type: 'syncFromStorage',
              colors: snapshot.colors,
              locked: snapshot.locked,
              settings: { harmony: snapshot.harmony, mood: snapshot.mood },
              anchorIndex: snapshot.anchorIndex,
            })
          }
        }
      }

      if (event.key === HISTORY_STORAGE_KEY || event.key === null) {
        const nextHistory = readStoredHistory()
        setPaletteHistory((current) =>
          historyListsEqual(current, nextHistory) ? current : nextHistory,
        )
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const recordHistory = useCallback(
    (colors: readonly string[], paletteSettings: PaletteSettings) => {
      setPaletteHistory((entries) =>
        recordHistoryEntry(entries, {
          colors,
          harmony: paletteSettings.harmony,
          mood: paletteSettings.mood,
        }),
      )
    },
    [],
  )

  const generate = useCallback((): boolean => {
    const latest = latestRef.current
    if (latest.swatches.every((swatch) => swatch.locked)) return false

    const result = generatePalette({
      swatches: latest.swatches,
      harmony: latest.settings.harmony,
      mood: latest.settings.mood,
      anchorIndex: latest.anchorIndex,
    })
    const nextColors = latest.swatches.map((swatch, index) =>
      swatch.locked ? swatch.hex : (result.colors[index] ?? swatch.hex),
    )
    dispatch({ type: 'generate', candidates: result.colors })
    if (nextColors.some((hex, index) => hex !== latest.swatches[index].hex)) {
      recordHistory(nextColors, latest.settings)
    }
    return true
  }, [recordHistory])

  const applySettings = useCallback(
    (patch: Partial<PaletteSettings>): SettingsApplyResult => {
      const latest = latestRef.current
      const next = { ...latest.settings, ...patch }
      if (settingsEqual(latest.settings, next)) return 'unchanged'

      const hasUnlocked = latest.swatches.some((swatch) => !swatch.locked)
      if (!hasUnlocked) {
        dispatch({ type: 'applySettings', settings: next, candidates: null })
        return 'locked'
      }

      const result = generatePalette({
        swatches: latest.swatches,
        harmony: next.harmony,
        mood: next.mood,
        anchorIndex: latest.anchorIndex,
      })
      const nextColors = latest.swatches.map((swatch, index) =>
        swatch.locked ? swatch.hex : (result.colors[index] ?? swatch.hex),
      )
      dispatch({ type: 'applySettings', settings: next, candidates: result.colors })
      recordHistory(nextColors, next)
      return 'regenerated'
    },
    [recordHistory],
  )

  const setHarmony = useCallback(
    (harmony: HarmonyMode) => applySettings({ harmony }),
    [applySettings],
  )

  const setMood = useCallback((mood: MoodMode) => applySettings({ mood }), [applySettings])

  /**
   * Chooses an explicit locked chromatic anchor, or null for Automatic.
   * Regenerates unlocked colors like a harmony/mood change and records one
   * undo/history step. Invalid or ineligible explicit choices are ignored.
   */
  const setAnchor = useCallback(
    (nextIndex: number | null): SettingsApplyResult => {
      const latest = latestRef.current
      const normalized =
        nextIndex === null
          ? null
          : isValidAnchorIndex(nextIndex, latest.swatches.length)
            ? nextIndex
            : null
      if (normalized === latest.anchorIndex) return 'unchanged'

      if (normalized !== null) {
        const target = latest.swatches[normalized]
        if (!target?.locked || !isChromaticHex(target.hex)) return 'unchanged'
      }

      if (latest.swatches.every((swatch) => swatch.locked)) {
        dispatch({ type: 'applyAnchor', anchorIndex: normalized, candidates: null })
        return 'locked'
      }

      const result = generatePalette({
        swatches: latest.swatches,
        harmony: latest.settings.harmony,
        mood: latest.settings.mood,
        anchorIndex: normalized,
      })
      const nextColors = latest.swatches.map((swatch, index) =>
        swatch.locked ? swatch.hex : (result.colors[index] ?? swatch.hex),
      )
      dispatch({ type: 'applyAnchor', anchorIndex: normalized, candidates: result.colors })
      recordHistory(nextColors, latest.settings)
      return 'regenerated'
    },
    [recordHistory],
  )

  const addColor = useCallback((): boolean => {
    const latest = latestRef.current
    if (latest.swatches.length >= PALETTE_LIMITS.max) return false

    const effectiveAnchor = resolveHarmonyAnchor(latest.swatches, latest.anchorIndex)
    const result = generateAdditionalColor({
      colors: latest.swatches.map((swatch) => swatch.hex),
      harmony: latest.settings.harmony,
      mood: latest.settings.mood,
      anchorIndex: effectiveAnchor.index,
    })
    const nextColors = [...latest.swatches.map((swatch) => swatch.hex), result.hex]
    dispatch({ type: 'addColor', hex: result.hex })
    recordHistory(nextColors, latest.settings)
    return true
  }, [recordHistory])

  const applyExtraction = useCallback(
    (extractedColors: readonly string[], targetCount: number): boolean => {
      const latest = latestRef.current
      if (latest.swatches.every((swatch) => swatch.locked)) return false

      const normalized: string[] = []
      for (const rawHex of extractedColors) {
        const hex = normalizeHex(rawHex)
        if (!hex) return false
        normalized.push(hex)
      }

      const lockedCount = latest.swatches.filter((swatch) => swatch.locked).length
      const minimumTarget = Math.max(PALETTE_LIMITS.min, lockedCount + 1)
      if (
        !Number.isInteger(targetCount) ||
        targetCount < minimumTarget ||
        targetCount > PALETTE_LIMITS.max
      ) {
        return false
      }
      if (normalized.length !== targetCount - lockedCount) return false
      const slots = arrangeExtraction(latest.swatches, normalized, targetCount)
      if (slots.length === 0) return false

      const finalColors = slots.map((slot) => slot.hex)
      const currentColors = latest.swatches.map((swatch) => swatch.hex)
      dispatch({ type: 'applyExtraction', extracted: normalized, targetCount })
      if (
        finalColors.length !== currentColors.length ||
        finalColors.some((hex, index) => hex !== currentColors[index])
      ) {
        recordHistory(finalColors, latest.settings)
      }
      return true
    },
    [recordHistory],
  )

  const removeColor = useCallback(
    (id: string) => {
      const latest = latestRef.current
      if (latest.swatches.length <= PALETTE_LIMITS.min) return
      if (!latest.swatches.some((swatch) => swatch.id === id)) return
      const nextSwatches = latest.swatches.filter((swatch) => swatch.id !== id)
      dispatch({ type: 'removeColor', id })
      recordHistory(
        nextSwatches.map((swatch) => swatch.hex),
        latest.settings,
      )
    },
    [recordHistory],
  )

  const toggleLock = useCallback((id: string) => {
    dispatch({ type: 'toggleLock', id })
  }, [])

  const setColor = useCallback(
    (id: string, hex: string) => {
      const normalized = normalizeHex(hex)
      if (!normalized) return
      const latest = latestRef.current
      const current = latest.swatches.find((swatch) => swatch.id === id)
      if (!current || current.hex === normalized) return
      const nextColors = latest.swatches.map((swatch) =>
        swatch.id === id ? normalized : swatch.hex,
      )
      dispatch({ type: 'setColor', id, hex: normalized })
      recordHistory(nextColors, latest.settings)
    },
    [recordHistory],
  )

  /**
   * Commits a full adjustment session as one undo entry. Locked swatches stay
   * untouched, and an adjustment that changes nothing returns false so no
   * no-op snapshot or history entry is recorded.
   */
  const applyAdjustments = useCallback(
    (offsets: AdjustmentOffsets, overrides: SwatchAdjustmentOverrides = {}): boolean => {
      const latest = latestRef.current
      if (latest.swatches.every((swatch) => swatch.locked)) return false

      const adjusted = resolveAdjustedSwatches(latest.swatches, offsets, overrides).map(
        (swatch) => swatch.hex,
      )
      if (adjusted.every((hex, index) => hex === latest.swatches[index].hex)) return false

      dispatch({ type: 'applyColors', colors: adjusted })
      recordHistory(adjusted, latest.settings)
      return true
    },
    [recordHistory],
  )

  /**
   * Commits the active color-vision simulation as one undo/history step.
   * Locked swatches stay untouched; no-op simulations return false.
   */
  const applyColorVision = useCallback(
    (mode: ColorVisionMode): boolean => {
      if (mode === 'off') return false
      const latest = latestRef.current
      const simulated = simulateSwatches(latest.swatches, mode)
      if (simulated.every((hex, index) => hex === latest.swatches[index].hex)) {
        return false
      }

      dispatch({ type: 'applyColors', colors: simulated })
      recordHistory(simulated, latest.settings)
      return true
    },
    [recordHistory],
  )

  /** Moves one swatch to a new index, preserving IDs/locks; undoable and recorded. */
  const reorderSwatches = useCallback(
    (fromIndex: number, toIndex: number): boolean => {
      const latest = latestRef.current
      const count = latest.swatches.length
      if (
        !Number.isInteger(fromIndex) ||
        !Number.isInteger(toIndex) ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= count ||
        toIndex >= count ||
        fromIndex === toIndex
      ) {
        return false
      }

      const next = [...latest.swatches]
      const [moved] = next.splice(fromIndex, 1)
      if (!moved) return false
      next.splice(toIndex, 0, moved)
      dispatch({ type: 'reorder', fromIndex, toIndex })
      recordHistory(
        next.map((swatch) => swatch.hex),
        latest.settings,
      )
      return true
    },
    [recordHistory],
  )

  const restorePaletteRecord = useCallback(
    (
      record: {
        colors: readonly string[]
        harmony: HarmonyMode
        mood: MoodMode
        anchorIndex?: number | null
      },
      recordInHistory: boolean,
    ): boolean => {
      if (!isHarmonyMode(record.harmony) || !isMoodMode(record.mood)) return false
      const colors: string[] = []
      for (const rawHex of record.colors) {
        const hex = normalizeHex(rawHex)
        if (!hex) return false
        colors.push(hex)
      }
      if (colors.length < PALETTE_LIMITS.min || colors.length > PALETTE_LIMITS.max) return false

      const settings = { harmony: record.harmony, mood: record.mood }
      const anchorIndex = isValidAnchorIndex(record.anchorIndex, colors.length)
        ? record.anchorIndex
        : null
      dispatch({ type: 'restoreHistory', colors, settings, anchorIndex })
      if (recordInHistory) recordHistory(colors, settings)
      return true
    },
    [recordHistory],
  )

  /**
   * Restores a durable history entry as an undoable palette change. Restoring
   * itself does not add a new history entry; locks reset to unlocked.
   */
  const restoreHistory = useCallback(
    (record: PaletteHistoryRecord): boolean => restorePaletteRecord(record, false),
    [restorePaletteRecord],
  )

  /**
   * Restores a favorite palette as an undoable palette change. Unlike the
   * history viewer itself, loading a favorite is recorded as a new durable
   * history state (consecutive duplicates are still suppressed).
   */
  const restoreFavorite = useCallback(
    (record: FavoritePalette): boolean => restorePaletteRecord(record, true),
    [restorePaletteRecord],
  )

  /**
   * Imports a palette JSON selection as an undoable palette change. Locks
   * reset to unlocked, one durable history entry is recorded, and an optional
   * explicit anchor position is preserved (effective once its row is locked).
   */
  const importPalette = useCallback(
    (record: {
      colors: readonly string[]
      harmony: HarmonyMode
      mood: MoodMode
      anchorIndex?: number | null
    }): boolean => restorePaletteRecord(record, true),
    [restorePaletteRecord],
  )

  /** Merges imported durable history entries without touching the palette/undo. */
  const importHistoryEntries = useCallback((imported: readonly PaletteHistoryRecord[]) => {
    setPaletteHistory((entries) => mergeHistoryEntries(entries, imported))
  }, [])

  /**
   * Starts a fresh unlocked palette from the supplied generation defaults.
   * Reuses the restore path so the previous palette/settings/locks are
   * undoable in one step and the new state is recorded in durable history.
   */
  const newPaletteFromPreferences = useCallback(
    (input: GenerationPreferences): boolean => {
      const prefs = normalizePreferences(input)
      const placeholders = Array.from({ length: prefs.colorCount }, () => ({
        hex: '#000000',
        locked: false,
      }))
      const generated = generatePalette({
        swatches: placeholders,
        harmony: prefs.harmony,
        mood: prefs.mood,
      })
      const settings = { harmony: prefs.harmony, mood: prefs.mood }
      dispatch({ type: 'restoreHistory', colors: generated.colors, settings })
      recordHistory(generated.colors, settings)
      return true
    },
    [recordHistory],
  )

  const deleteHistoryEntry = useCallback((id: string) => {
    setPaletteHistory((entries) => removeHistoryEntry(entries, id))
  }, [])

  const clearHistory = useCallback(() => {
    setPaletteHistory(clearHistoryEntries())
  }, [])

  const undo = useCallback(() => {
    dispatch({ type: 'undo' })
  }, [])

  const redo = useCallback(() => {
    dispatch({ type: 'redo' })
  }, [])

  return {
    swatches,
    settings,
    anchorIndex,
    canUndo: history.length > 0,
    canRedo: future.length > 0,
    canAdd: swatches.length < PALETTE_LIMITS.max,
    canRemove: swatches.length > PALETTE_LIMITS.min,
    paletteHistory,
    generate,
    addColor,
    applyExtraction,
    removeColor,
    toggleLock,
    setColor,
    applyAdjustments,
    applyColorVision,
    reorderSwatches,
    restoreHistory,
    restoreFavorite,
    importPalette,
    importHistoryEntries,
    newPaletteFromPreferences,
    deleteHistoryEntry,
    clearHistory,
    setHarmony,
    setMood,
    setAnchor,
    undo,
    redo,
  }
}
