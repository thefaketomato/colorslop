import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react'
import {
  ChartNoAxesColumn,
  ChevronDown,
  Dices,
  Download,
  Eye,
  History as HistoryIcon,
  ImagePlus,
  Plus,
  Redo2,
  Settings,
  SlidersHorizontal,
  Star,
  Undo2,
} from 'lucide-react'
import { ColorEditorDialog } from './components/ColorEditorDialog'
import { ExportImportDialog } from './components/ExportImportDialog'
import { GitHubMark } from './components/GitHubMark'
import {
  COLOR_VISION_SIDEBAR_ID,
  ColorVisionPanel,
} from './components/ColorVisionPanel'
import { ExtractImageDialog } from './components/ExtractImageDialog'
import { Palette } from './components/Palette'
import {
  ADJUSTMENTS_SIDEBAR_ID,
  PaletteAdjustments,
} from './components/PaletteAdjustments'
import {
  FAVORITES_SIDEBAR_ID,
  PaletteFavoritesPanel,
} from './components/PaletteFavoritesPanel'
import {
  HISTORY_SIDEBAR_ID,
  PaletteHistoryPanel,
} from './components/PaletteHistoryPanel'
import { INSIGHTS_SIDEBAR_ID, PaletteInsights } from './components/PaletteInsights'
import { PreferencesDialog } from './components/PreferencesDialog'
import { StylePicker, type AnchorOption, type PickerKind } from './components/StylePicker'
import { GITHUB_REPO_URL, PALETTE_LIMITS } from './config'
import { useFavorites } from './hooks/useFavorites'
import { useImageImport } from './hooks/useImageImport'
import { usePalette } from './hooks/usePalette'
import { usePreferences } from './hooks/usePreferences'
import { useSpaceGenerateGuard } from './hooks/useSpaceGenerateGuard'
import { useViewportWidth } from './hooks/useViewportWidth'
import {
  ZERO_ADJUSTMENTS,
  hasAdjustmentOffsets,
  hasAdjustmentOverrides,
  resolveAdjustedSwatches,
  type AdjustmentOffsets,
} from './lib/adjustments'
import { isChromaticHex, resolveHarmonyAnchor } from './lib/anchor'
import { hsvToHex, type Hsv } from './lib/color'
import {
  COLOR_VISION_OPTIONS,
  colorVisionLabel,
  simulateSwatches,
  type ColorVisionMode,
} from './lib/colorVision'
import { COLOR_NAME_LIST_VARIANT } from './lib/colorNames'
import type { FavoritePalette } from './lib/favorites'
import { HARMONY_OPTIONS, MOOD_OPTIONS, type HarmonyMode, type MoodMode } from './lib/harmonies'
import type { PaletteHistoryRecord } from './lib/paletteHistory'
import type { Preferences } from './lib/preferences'
import type { RampStep } from './lib/ramps'
import {
  computeSidebarWidth,
  computeStageWidth,
  shouldStackLayout,
  shouldUseCompactPickers,
} from './lib/layout'
import './App.css'
import brandMarkUrl from './assets/brand-mark.svg'

interface ToastState {
  id: number
  message: string
}

interface ExtractRequest {
  id: number
  file: File | null
}

type OpenPickerKind = PickerKind
type SidebarKind = 'insights' | 'adjustments' | 'history' | 'favorites' | 'vision'

const TOAST_DURATION = 2400

function detectApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  return /mac|iphone|ipad|ipod/i.test(`${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`)
}

function App() {
  const { preferences, setPreferences } = usePreferences()
  const {
    swatches,
    settings,
    anchorIndex,
    canUndo,
    canRedo,
    canAdd,
    canRemove,
    generate,
    addColor,
    applyExtraction,
    removeColor,
    toggleLock,
    setColor,
    applyAdjustments,
    applyColorVision,
    reorderSwatches,
    paletteHistory,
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
  } = usePalette(preferences)
  const { favorites, saveFavorite, updateFavorite, deleteFavorite, importFavorites } =
    useFavorites()

  const harmonyAnchor = resolveHarmonyAnchor(swatches, anchorIndex)
  const anchorOptions: AnchorOption[] = swatches.flatMap((swatch, index) =>
    swatch.locked && isChromaticHex(swatch.hex) ? [{ index, hex: swatch.hex }] : [],
  )

  const allLocked = swatches.every((swatch) => swatch.locked)
  const unlockedCount = swatches.reduce((count, swatch) => count + (swatch.locked ? 0 : 1), 0)
  const viewportWidth = useViewportWidth()
  const [openSidebar, setOpenSidebar] = useState<SidebarKind | null>(null)
  const insightsOpen = openSidebar === 'insights'
  const adjustmentsOpen = openSidebar === 'adjustments'
  const historyOpen = openSidebar === 'history'
  const favoritesOpen = openSidebar === 'favorites'
  const visionOpen = openSidebar === 'vision'
  const [adjustmentOffsets, setAdjustmentOffsets] = useState<AdjustmentOffsets>(ZERO_ADJUSTMENTS)
  const [adjustmentOverrides, setAdjustmentOverrides] = useState<Record<string, string>>({})
  // View-only color vision simulation; intentionally UI state only (not
  // persisted, shared, or part of palette undo history).
  const [visionMode, setVisionMode] = useState<ColorVisionMode>('off')
  const visionOption =
    COLOR_VISION_OPTIONS.find((option) => option.id === visionMode) ??
    COLOR_VISION_OPTIONS[0]
  const sidebarWidth = computeSidebarWidth(viewportWidth)
  const stageWidth = computeStageWidth(viewportWidth, openSidebar !== null)
  const hasAdjustmentDraft =
    adjustmentsOpen &&
    !allLocked &&
    (hasAdjustmentOffsets(adjustmentOffsets) || hasAdjustmentOverrides(adjustmentOverrides))
  const displaySwatches = hasAdjustmentDraft
    ? resolveAdjustedSwatches(swatches, adjustmentOffsets, adjustmentOverrides)
    : swatches
  const hasAdjustmentChanges =
    hasAdjustmentDraft &&
    displaySwatches.some((swatch, index) => swatch.hex !== swatches[index].hex)
  const hasVisionChanges =
    visionMode !== 'off' &&
    simulateSwatches(swatches, visionMode).some(
      (hex, index) => hex !== swatches[index].hex,
    )
  const stacked = shouldStackLayout(stageWidth, swatches.length)
  const compactPickers = shouldUseCompactPickers(stageWidth)
  // Remember which header layout a picker was opened in. If the layout
  // changes, the stored flag no longer matches, so the popover closes without
  // an extra state-sync effect.
  const [openPicker, setOpenPicker] = useState<{
    kind: OpenPickerKind
    compact: boolean
  } | null>(null)
  const activePicker = openPicker?.compact === compactPickers ? openPicker.kind : null
  const [toast, setToast] = useState<ToastState | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const toastIdRef = useRef(0)
  const [extractRequest, setExtractRequest] = useState<ExtractRequest | null>(null)
  const extractIdRef = useRef(0)
  const extractButtonRef = useRef<HTMLButtonElement>(null)
  const [preferencesOpen, setPreferencesOpen] = useState(false)
  const preferencesTriggerRef = useRef<HTMLButtonElement>(null)
  const wasPreferencesOpenRef = useRef(false)
  const [exportOpen, setExportOpen] = useState(false)
  const exportTriggerRef = useRef<HTMLButtonElement>(null)
  const wasExportOpenRef = useRef(false)
  const [editorRequest, setEditorRequest] = useState<{
    swatchId: string
    trigger: HTMLButtonElement | null
  } | null>(null)
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const editorOpen = editorRequest !== null
  const editorSwatch = editorRequest
    ? swatches.find((swatch) => swatch.id === editorRequest.swatchId) ?? null
    : null
  const editorIndex = editorSwatch ? swatches.indexOf(editorSwatch) : -1
  const lastEditorTriggerRef = useRef<HTMLButtonElement | null>(null)
  const wasEditorOpenRef = useRef(false)
  const previousSidebarRef = useRef<SidebarKind | null>(null)
  const insightsTriggerRef = useRef<HTMLButtonElement>(null)
  const adjustmentsTriggerRef = useRef<HTMLButtonElement>(null)
  const historyTriggerRef = useRef<HTMLButtonElement>(null)
  const favoritesTriggerRef = useRef<HTMLButtonElement>(null)
  const visionTriggerRef = useRef<HTMLButtonElement>(null)
  const wasExtractOpenRef = useRef(false)

  const appStyle = { '--sidebar-width': `${sidebarWidth}px` } as CSSProperties

  const notify = useCallback((message: string) => {
    toastIdRef.current += 1
    setToast({ id: toastIdRef.current, message })
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, TOAST_DURATION)
  }, [])

  useEffect(
    () => () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    },
    [],
  )

  const closePicker = useCallback(() => setOpenPicker(null), [])
  const togglePicker = useCallback(
    (kind: OpenPickerKind) => {
      setOpenPicker((current) => {
        const isActive = current?.compact === compactPickers && current.kind === kind
        return isActive ? null : { kind, compact: compactPickers }
      })
    },
    [compactPickers],
  )
  const resetAdjustments = useCallback(() => {
    setAdjustmentOffsets(ZERO_ADJUSTMENTS)
    setAdjustmentOverrides({})
  }, [])

  const handleGenerate = useCallback(() => {
    resetAdjustments()
    if (!generate()) {
      notify('All colors are locked. Unlock a color to generate.')
    }
  }, [generate, notify, resetAdjustments])

  // Every close path that returns focus to a trigger must use this helper so
  // the next Space generates instead of reactivating the trigger natively.
  const focusWithSpaceGuard = useSpaceGenerateGuard(handleGenerate)

  // One right sidebar at a time. Switching/closing panels also cancels any
  // uncommitted adjustment preview without creating history.
  const toggleInsights = useCallback(() => {
    setAdjustmentOffsets(ZERO_ADJUSTMENTS)
    setOpenSidebar((current) => (current === 'insights' ? null : 'insights'))
  }, [])
  const closeInsights = useCallback(() => {
    setAdjustmentOffsets(ZERO_ADJUSTMENTS)
    setOpenSidebar((current) => (current === 'insights' ? null : current))
  }, [])
  const toggleAdjustments = useCallback(() => {
    resetAdjustments()
    setOpenSidebar((current) => (current === 'adjustments' ? null : 'adjustments'))
  }, [resetAdjustments])
  const closeAdjustments = useCallback(() => {
    resetAdjustments()
    setOpenSidebar((current) => (current === 'adjustments' ? null : current))
  }, [resetAdjustments])
  const toggleHistory = useCallback(() => {
    resetAdjustments()
    setOpenSidebar((current) => (current === 'history' ? null : 'history'))
  }, [resetAdjustments])
  const closeHistory = useCallback(() => {
    resetAdjustments()
    setOpenSidebar((current) => (current === 'history' ? null : current))
  }, [resetAdjustments])
  const toggleFavorites = useCallback(() => {
    resetAdjustments()
    setOpenSidebar((current) => (current === 'favorites' ? null : 'favorites'))
  }, [resetAdjustments])
  const closeFavorites = useCallback(() => {
    resetAdjustments()
    setOpenSidebar((current) => (current === 'favorites' ? null : current))
  }, [resetAdjustments])
  const toggleVision = useCallback(() => {
    resetAdjustments()
    setOpenSidebar((current) => (current === 'vision' ? null : 'vision'))
  }, [resetAdjustments])
  const closeVision = useCallback(() => {
    resetAdjustments()
    setOpenSidebar((current) => (current === 'vision' ? null : current))
  }, [resetAdjustments])

  const handleAdjustmentChange = useCallback((next: AdjustmentOffsets) => {
    setAdjustmentOffsets(next)
  }, [])

  const handleAdjustmentSwatchChange = useCallback((swatchId: string, next: Hsv) => {
    const hex = hsvToHex(next.h, next.s, next.v)
    setAdjustmentOverrides((current) => {
      if (current[swatchId] === hex) return current
      return { ...current, [swatchId]: hex }
    })
  }, [])

  const handleApplyAdjustments = useCallback((): boolean => {
    const applied = applyAdjustments(adjustmentOffsets, adjustmentOverrides)
    resetAdjustments()
    if (applied) notify('Adjustments applied')
    return applied
  }, [applyAdjustments, adjustmentOffsets, adjustmentOverrides, notify, resetAdjustments])

  const handleVisionSelect = useCallback((mode: ColorVisionMode) => {
    setVisionMode(mode)
  }, [])
  const handleApplyColorVision = useCallback((): boolean => {
    if (visionMode === 'off') return false
    const label = colorVisionLabel(visionMode)
    const applied = applyColorVision(visionMode)
    if (!applied) return false
    resetAdjustments()
    setVisionMode('off')
    notify(`Applied ${label} to palette`)
    return true
  }, [applyColorVision, notify, resetAdjustments, visionMode])

  // Any sidebar close that leaves focus on its trigger (close button, Esc,
  // Cancel, or keyboard toggle) arms the shared one-shot Space guard.
  useEffect(() => {
    const previous = previousSidebarRef.current
    previousSidebarRef.current = openSidebar
    if (!previous || openSidebar) return
    const trigger =
      previous === 'insights'
        ? insightsTriggerRef.current
        : previous === 'adjustments'
          ? adjustmentsTriggerRef.current
          : previous === 'history'
            ? historyTriggerRef.current
            : previous === 'favorites'
              ? favoritesTriggerRef.current
              : visionTriggerRef.current
    if (trigger && document.activeElement === trigger) {
      focusWithSpaceGuard(trigger)
    }
  }, [focusWithSpaceGuard, openSidebar])

  const handleAddColor = useCallback(() => {
    resetAdjustments()
    addColor()
  }, [addColor, resetAdjustments])

  const handleRemoveColor = useCallback(
    (id: string) => {
      resetAdjustments()
      removeColor(id)
    },
    [removeColor, resetAdjustments],
  )

  const handleReorderSwatches = useCallback(
    (fromIndex: number, toIndex: number) => {
      resetAdjustments()
      reorderSwatches(fromIndex, toIndex)
    },
    [reorderSwatches, resetAdjustments],
  )

  const handleToggleLock = useCallback(
    (id: string) => {
      resetAdjustments()
      toggleLock(id)
    },
    [resetAdjustments, toggleLock],
  )

  const handleColorChange = useCallback(
    (id: string, hex: string) => {
      resetAdjustments()
      setColor(id, hex)
    },
    [resetAdjustments, setColor],
  )

  const handleUndo = useCallback(() => {
    resetAdjustments()
    undo()
  }, [resetAdjustments, undo])

  const handleRedo = useCallback(() => {
    resetAdjustments()
    redo()
  }, [redo, resetAdjustments])

  const handleRestoreHistory = useCallback(
    (record: PaletteHistoryRecord) => {
      if (restoreHistory(record)) notify('Palette restored from history')
    },
    [notify, restoreHistory],
  )

  const handleSaveFavorite = useCallback(
    (input: { name: string; tags: string }) => {
      saveFavorite({
        colors: swatches.map((swatch) => swatch.hex),
        harmony: settings.harmony,
        mood: settings.mood,
        name: input.name,
        tags: input.tags,
      })
      notify('Saved to favorites')
    },
    [notify, saveFavorite, settings.harmony, settings.mood, swatches],
  )

  const handleUpdateFavorite = useCallback(
    (id: string, patch: { name: string; tags: string }) => {
      updateFavorite(id, patch)
      notify('Favorite updated')
    },
    [notify, updateFavorite],
  )

  const handleDeleteFavorite = useCallback(
    (id: string) => {
      deleteFavorite(id)
      notify('Favorite removed')
    },
    [deleteFavorite, notify],
  )

  const handleRestoreFavorite = useCallback(
    (favorite: FavoritePalette) => {
      resetAdjustments()
      if (restoreFavorite(favorite)) notify('Palette restored from favorites')
    },
    [notify, resetAdjustments, restoreFavorite],
  )

  const handleImportFavorites = useCallback(
    (entries: FavoritePalette[]) => {
      importFavorites(entries)
    },
    [importFavorites],
  )

  const handleOpenColorEditor = useCallback(
    (swatchId: string, trigger: HTMLButtonElement | null) => {
      resetAdjustments()
      setOpenPicker(null)
      lastEditorTriggerRef.current = trigger
      setEditorRequest({ swatchId, trigger })
    },
    [resetAdjustments],
  )

  const handleColorEditorClose = useCallback(() => setEditorRequest(null), [])

  const handleColorEditorApply = useCallback(
    (swatchId: string, hex: string, step: RampStep | null) => {
      resetAdjustments()
      setColor(swatchId, hex)
      setEditorRequest(null)
      notify(step ? `Applied step ${step} · ${hex}` : `Applied ${hex}`)
    },
    [notify, resetAdjustments, setColor],
  )

  // Return focus to the swatch's edit trigger whenever the dialog closes.
  useEffect(() => {
    const wasOpen = wasEditorOpenRef.current
    wasEditorOpenRef.current = editorOpen
    if (wasOpen && !editorOpen) {
      const trigger = lastEditorTriggerRef.current
      if (trigger?.isConnected) focusWithSpaceGuard(trigger)
      lastEditorTriggerRef.current = null
    }
  }, [editorOpen, focusWithSpaceGuard])

  const handleHarmonySelect = useCallback(
    (harmony: HarmonyMode) => {
      resetAdjustments()
      const result = setHarmony(harmony)
      if (result === 'locked') {
        notify('All colors are locked. Unlock a color to regenerate.')
      }
    },
    [notify, resetAdjustments, setHarmony],
  )

  const handleMoodSelect = useCallback(
    (mood: MoodMode) => {
      resetAdjustments()
      const result = setMood(mood)
      if (result === 'locked') {
        notify('All colors are locked. Unlock a color to regenerate.')
      }
    },
    [notify, resetAdjustments, setMood],
  )

  const handleAnchorSelect = useCallback(
    (nextIndex: number | null) => {
      resetAdjustments()
      const result = setAnchor(nextIndex)
      if (result === 'locked') {
        notify('All colors are locked. Unlock a color to regenerate.')
      }
    },
    [notify, resetAdjustments, setAnchor],
  )

  const openExtractDialog = useCallback(
    (file: File | null) => {
      if (allLocked) {
        notify('All colors are locked. Unlock a color to extract colors from an image.')
        return
      }
      // Close an open style picker, but keep the docked side panel open.
      resetAdjustments()
      setOpenPicker(null)
      extractIdRef.current += 1
      setExtractRequest({ id: extractIdRef.current, file })
    },
    [allLocked, notify, resetAdjustments],
  )

  const openPreferences = useCallback(() => {
    resetAdjustments()
    setOpenPicker(null)
    setPreferencesOpen(true)
  }, [resetAdjustments])

  const closePreferences = useCallback(() => setPreferencesOpen(false), [])

  const openExport = useCallback(() => {
    resetAdjustments()
    setOpenPicker(null)
    setExportOpen(true)
  }, [resetAdjustments])

  const closeExport = useCallback(() => setExportOpen(false), [])

  const handleSavePreferences = useCallback(
    (next: Preferences) => {
      setPreferences(next)
      notify('Preferences saved')
    },
    [notify, setPreferences],
  )

  const handleCreatePaletteFromDefaults = useCallback(
    (next: Preferences): boolean => {
      setPreferences(next)
      resetAdjustments()
      const created = newPaletteFromPreferences(next)
      if (created) notify('New palette created from defaults')
      return created
    },
    [newPaletteFromPreferences, notify, resetAdjustments, setPreferences],
  )

  // Return focus to the Preferences trigger whenever the dialog closes.
  useEffect(() => {
    const wasOpen = wasPreferencesOpenRef.current
    wasPreferencesOpenRef.current = preferencesOpen
    if (wasOpen && !preferencesOpen) {
      focusWithSpaceGuard(preferencesTriggerRef.current)
    }
  }, [focusWithSpaceGuard, preferencesOpen])

  // Return focus to the Export trigger whenever the dialog closes.
  useEffect(() => {
    const wasOpen = wasExportOpenRef.current
    wasExportOpenRef.current = exportOpen
    if (wasOpen && !exportOpen) {
      focusWithSpaceGuard(exportTriggerRef.current)
    }
  }, [exportOpen, focusWithSpaceGuard])

  const imageDropActive = useImageImport({
    enabled: extractRequest === null && !editorOpen && !preferencesOpen && !exportOpen,
    onImageFile: (file) => openExtractDialog(file),
    onRejected: notify,
  })

  // Return focus to the Extract button whenever the dialog closes.
  useEffect(() => {
    const wasOpen = wasExtractOpenRef.current
    const isOpen = extractRequest !== null
    wasExtractOpenRef.current = isOpen
    if (wasOpen && !isOpen) focusWithSpaceGuard(extractButtonRef.current)
  }, [extractRequest, focusWithSpaceGuard])

  const handleExtractClose = useCallback(() => setExtractRequest(null), [])

  const handleExtractApply = useCallback(
    (extractedColors: string[], targetCount: number): boolean => {
      resetAdjustments()
      if (!applyExtraction(extractedColors, targetCount)) return false
      setExtractRequest(null)
      notify('Palette updated from image')
      return true
    },
    [applyExtraction, notify, resetAdjustments],
  )

  const extractOpen = extractRequest !== null

  // Pointer clicks release button focus so the global Space shortcut keeps
  // generating palettes. Keyboard activation (detail === 0) keeps focus.
  const handleClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.detail === 0) return
    const target = event.target instanceof Element ? event.target : null
    const button = target?.closest('button')
    if (button instanceof HTMLElement) button.blur()
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null

      // Let inputs handle their own typing, undo and Space key.
      if (
        target?.closest(
          'input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"]',
        )
      ) {
        return
      }
      if (event.defaultPrevented || event.isComposing) return
      // An open picker or modal dialog owns keyboard interaction until it closes.
      if (activePicker !== null || extractOpen || editorOpen || preferencesOpen || exportOpen) {
        return
      }

      const key = event.key.toLowerCase()
      if ((event.metaKey || event.ctrlKey) && !event.altKey && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) {
          handleRedo()
        } else {
          handleUndo()
        }
        return
      }

      if (
        event.code === 'Space' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey
      ) {
        if (event.repeat) return
        // Keep native Space activation on focused buttons and links.
        if (target?.closest('button, a, [role="button"], summary')) return
        event.preventDefault()
        handleGenerate()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    activePicker,
    exportOpen,
    extractOpen,
    handleGenerate,
    handleRedo,
    handleUndo,
    preferencesOpen,
    editorOpen,
  ])

  const undoShortcut = detectApplePlatform() ? '⌘Z' : 'Ctrl+Z'
  const redoShortcut = detectApplePlatform() ? '⇧⌘Z' : 'Ctrl+Shift+Z'

  const harmonyPicker = (
    <StylePicker
      kind="harmony"
      value={settings.harmony}
      options={HARMONY_OPTIONS}
      isOpen={activePicker === 'harmony'}
      onToggle={() => togglePicker('harmony')}
      onClose={closePicker}
      onSelect={handleHarmonySelect}
      anchor={{
        options: anchorOptions,
        value: harmonyAnchor.source === 'explicit' ? harmonyAnchor.index : null,
        hasIneligibleSelection: anchorIndex !== null && harmonyAnchor.source !== 'explicit',
        onSelect: handleAnchorSelect,
      }}
      onSpaceGenerate={handleGenerate}
    />
  )

  const moodPicker = (
    <StylePicker
      kind="mood"
      value={settings.mood}
      options={MOOD_OPTIONS}
      isOpen={activePicker === 'mood'}
      onToggle={() => togglePicker('mood')}
      onClose={closePicker}
      onSelect={handleMoodSelect}
      onSpaceGenerate={handleGenerate}
    />
  )

  const visionTrigger = (
    <div className="style-picker vision-picker style-picker--vision">
      <button
        ref={visionTriggerRef}
        type="button"
        className="btn style-picker__trigger vision-picker__trigger vision-trigger"
        aria-label={`Color vision: ${visionOption.label}`}
        title={`Color vision simulation: ${visionOption.label}`}
        aria-expanded={visionOpen}
        aria-controls={visionOpen ? COLOR_VISION_SIDEBAR_ID : undefined}
        data-active={visionMode !== 'off'}
        onClick={toggleVision}
      >
        <Eye size={17} strokeWidth={2.1} aria-hidden="true" className="style-picker__icon" />
        <span className="style-picker__category" aria-hidden="true">
          Vision
        </span>
        <span className="style-picker__value" aria-hidden="true">
          {visionOption.shortLabel}
        </span>
        <ChevronDown
          size={14}
          strokeWidth={2.3}
          aria-hidden="true"
          className="style-picker__chevron"
        />
      </button>
    </div>
  )

  const githubLink = (
    <a
      className="btn btn--icon topbar__github"
      href={GITHUB_REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="View Colorslop source on GitHub"
      title="Source code on GitHub — opens in a new tab"
    >
      <GitHubMark size={18} />
    </a>
  )

  const preferencesButton = (
    <button
      ref={preferencesTriggerRef}
      type="button"
      className="btn btn--icon preferences-trigger"
      aria-label="Preferences"
      title="Preferences — defaults and display options"
      aria-haspopup="dialog"
      onClick={openPreferences}
    >
      <Settings size={18} strokeWidth={2.1} aria-hidden="true" />
    </button>
  )

  const adjustmentsButton = (
    <button
      ref={adjustmentsTriggerRef}
      type="button"
      className="btn btn--icon adjustments-trigger"
      aria-label="Palette adjustments"
      title="Palette adjustments — hue, saturation, brightness & temperature"
      aria-expanded={adjustmentsOpen}
      aria-controls={adjustmentsOpen ? ADJUSTMENTS_SIDEBAR_ID : undefined}
      onClick={toggleAdjustments}
    >
      <SlidersHorizontal size={18} strokeWidth={2.1} aria-hidden="true" />
    </button>
  )

  const historyButton = (
    <button
      ref={historyTriggerRef}
      type="button"
      className="btn btn--icon history-trigger"
      aria-label="Palette history"
      title="Palette history — recent palettes"
      aria-expanded={historyOpen}
      aria-controls={historyOpen ? HISTORY_SIDEBAR_ID : undefined}
      onClick={toggleHistory}
    >
      <HistoryIcon size={18} strokeWidth={2.1} aria-hidden="true" />
    </button>
  )

  const favoritesButton = (
    <button
      ref={favoritesTriggerRef}
      type="button"
      className="btn btn--icon favorites-trigger"
      aria-label="Palette favorites"
      title="Palette favorites — curated palettes"
      aria-expanded={favoritesOpen}
      aria-controls={favoritesOpen ? FAVORITES_SIDEBAR_ID : undefined}
      onClick={toggleFavorites}
    >
      <Star size={18} strokeWidth={2.1} aria-hidden="true" />
    </button>
  )

  const insightsButton = (
    <button
      ref={insightsTriggerRef}
      type="button"
      className="btn btn--icon insights-trigger"
      aria-label="Palette insights"
      title="Palette insights — contrast & statistics"
      aria-expanded={insightsOpen}
      aria-controls={insightsOpen ? INSIGHTS_SIDEBAR_ID : undefined}
      onClick={toggleInsights}
    >
      <ChartNoAxesColumn size={18} strokeWidth={2.1} aria-hidden="true" />
    </button>
  )

  const generateButton = (
    <button
      type="button"
      className="btn btn--generate"
      onClick={handleGenerate}
      title={
        allLocked
          ? 'All colors are locked — unlock one to generate'
          : 'Generate a new palette (Space)'
      }
      aria-label="Generate"
      aria-keyshortcuts="Space"
    >
      <Dices size={17} strokeWidth={2.3} aria-hidden="true" />
      <span className="btn__generate-label">Generate</span>
      <kbd className="btn__kbd" aria-hidden="true">
        Space
      </kbd>
    </button>
  )

  const addButton = (
    <button
      ref={addButtonRef}
      type="button"
      className="btn btn--icon"
      onClick={handleAddColor}
      disabled={!canAdd}
      aria-label="Add a color"
      title={canAdd ? 'Add a color' : `Maximum of ${PALETTE_LIMITS.max} colors reached`}
    >
      <Plus size={19} strokeWidth={2.3} aria-hidden="true" />
    </button>
  )

  const extractButton = (
    <button
      ref={extractButtonRef}
      type="button"
      className="btn btn--icon"
      onClick={() => openExtractDialog(null)}
      aria-label="Extract colors from image"
      title="Extract colors from image"
    >
      <ImagePlus size={18} strokeWidth={2.1} aria-hidden="true" />
    </button>
  )

  const undoButton = (
    <button
      type="button"
      className="btn btn--icon"
      onClick={handleUndo}
      disabled={!canUndo}
      aria-label="Undo last change"
      title={canUndo ? `Undo (${undoShortcut})` : 'Nothing to undo'}
      aria-keyshortcuts="Control+Z Meta+Z"
    >
      <Undo2 size={18} strokeWidth={2.2} aria-hidden="true" />
    </button>
  )

  const redoButton = (
    <button
      type="button"
      className="btn btn--icon"
      onClick={handleRedo}
      disabled={!canRedo}
      aria-label="Redo last change"
      title={canRedo ? `Redo (${redoShortcut})` : 'Nothing to redo'}
      aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z"
    >
      <Redo2 size={18} strokeWidth={2.2} aria-hidden="true" />
    </button>
  )

  const shareButton = (
    <button
      ref={exportTriggerRef}
      type="button"
      className="btn btn--share"
      onClick={openExport}
      aria-label="Export and import palette"
      aria-haspopup="dialog"
      title="Export & import — copy, save, or restore palette data"
    >
      <Download size={17} strokeWidth={2.2} aria-hidden="true" />
      <span className="btn__label--share">Export</span>
    </button>
  )

  return (
    <div
      className={`app ${stacked ? 'app--stacked' : 'app--columns'}${compactPickers ? ' app--compact-pickers' : ''}${insightsOpen ? ' app--insights-open' : ''}${adjustmentsOpen ? ' app--adjustments-open' : ''}${historyOpen ? ' app--history-open' : ''}${favoritesOpen ? ' app--favorites-open' : ''}${visionOpen ? ' app--vision-open' : ''}`}
      data-count={swatches.length}
      data-color-name-list={COLOR_NAME_LIST_VARIANT}
      style={appStyle}
      onClickCapture={handleClickCapture}
    >
      <h1 className="sr-only">Colorslop color palette generator</h1>

      <div className="stage">
        <header className={`topbar${compactPickers ? ' topbar--compact-pickers' : ''}`}>
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">
            <img src={brandMarkUrl} alt="" />
          </span>
          <span className="brand__name">Colorslop</span>
        </div>

        {compactPickers ? (
          <>
            <div className="toolbar" role="group" aria-label="Palette actions">
              {addButton}
              {extractButton}
              {favoritesButton}
              {historyButton}
              {adjustmentsButton}
              {insightsButton}
              {undoButton}
              {redoButton}
              {shareButton}
            </div>
            <div className="picker-row">
              {harmonyPicker}
              {moodPicker}
              {visionTrigger}
              {preferencesButton}
            </div>
          </>
        ) : (
          <>
            <div className="toolbar" role="group" aria-label="Palette actions">
              {harmonyPicker}
              {moodPicker}
              <span className="toolbar__divider" aria-hidden="true" />
              {generateButton}
              <span className="toolbar__divider" aria-hidden="true" />
              {addButton}
              {extractButton}
              {visionTrigger}
              {favoritesButton}
              {historyButton}
              {adjustmentsButton}
              {insightsButton}
              {undoButton}
              {redoButton}
              {shareButton}
            </div>
            <div className="topbar__utilities">
              {githubLink}
              {preferencesButton}
            </div>
          </>
        )}
      </header>

      <Palette
        swatches={displaySwatches}
        stacked={stacked}
        canRemove={canRemove}
        visionMode={visionMode}
        anchorIndex={harmonyAnchor.index}
        onToggleLock={handleToggleLock}
        onColorChange={handleColorChange}
        onRemove={handleRemoveColor}
        onReorder={handleReorderSwatches}
        onOpenColorEditor={handleOpenColorEditor}
        onNotify={notify}
        focusWithSpaceGuard={focusWithSpaceGuard}
        removeFocusFallbackRef={addButtonRef}
        showColorNames={preferences.showColorNames}
        roundedSwatches={preferences.roundedSwatches}
      />

      {compactPickers && (
        <div className="mobile-generate-bar">
          {generateButton}
        </div>
      )}
      </div>

      {insightsOpen && (
        <PaletteInsights
          swatches={swatches}
          settings={settings}
          onClose={closeInsights}
          triggerRef={insightsTriggerRef}
        />
      )}

      {adjustmentsOpen && (
        <PaletteAdjustments
          offsets={adjustmentOffsets}
          swatches={displaySwatches}
          pinnedSwatchIds={Object.keys(adjustmentOverrides)}
          swatchCount={swatches.length}
          unlockedCount={unlockedCount}
          allLocked={allLocked}
          hasDraft={
            hasAdjustmentOffsets(adjustmentOffsets) || hasAdjustmentOverrides(adjustmentOverrides)
          }
          hasChanges={hasAdjustmentChanges}
          onChange={handleAdjustmentChange}
          onSwatchColorChange={handleAdjustmentSwatchChange}
          onApply={handleApplyAdjustments}
          onReset={resetAdjustments}
          onCancel={closeAdjustments}
          triggerRef={adjustmentsTriggerRef}
        />
      )}

      {historyOpen && (
        <PaletteHistoryPanel
          entries={paletteHistory}
          colors={swatches.map((swatch) => swatch.hex)}
          settings={settings}
          onSelectEntry={handleRestoreHistory}
          onDeleteEntry={deleteHistoryEntry}
          onClearHistory={clearHistory}
          onClose={closeHistory}
          triggerRef={historyTriggerRef}
        />
      )}

      {favoritesOpen && (
        <PaletteFavoritesPanel
          favorites={favorites}
          colors={swatches.map((swatch) => swatch.hex)}
          settings={settings}
          onSave={handleSaveFavorite}
          onUpdate={handleUpdateFavorite}
          onDelete={handleDeleteFavorite}
          onRestore={handleRestoreFavorite}
          onImport={handleImportFavorites}
          onClose={closeFavorites}
          onNotify={notify}
          triggerRef={favoritesTriggerRef}
        />
      )}

      {visionOpen && (
        <ColorVisionPanel
          mode={visionMode}
          canApply={hasVisionChanges}
          allLocked={allLocked}
          onSelect={handleVisionSelect}
          onApply={handleApplyColorVision}
          onClose={closeVision}
          triggerRef={visionTriggerRef}
        />
      )}

      {preferencesOpen && (
        <PreferencesDialog
          preferences={preferences}
          onSave={handleSavePreferences}
          onCreatePalette={handleCreatePaletteFromDefaults}
          onClose={closePreferences}
        />
      )}

      {exportOpen && (
        <ExportImportDialog
          colors={swatches.map((swatch) => swatch.hex)}
          settings={settings}
          anchorIndex={anchorIndex}
          favorites={favorites}
          history={paletteHistory}
          onImportPalette={importPalette}
          onImportFavorites={importFavorites}
          onImportHistory={importHistoryEntries}
          onNotify={notify}
          onClose={closeExport}
        />
      )}

      {imageDropActive && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay__card">
            <span className="drop-overlay__icon">
              <ImagePlus size={24} strokeWidth={2} />
            </span>
            <span className="drop-overlay__title">Drop an image to extract colors</span>
            <span className="drop-overlay__hint">
              PNG, JPEG, WebP, or GIF · processed in your browser
            </span>
          </div>
        </div>
      )}

      {editorSwatch && editorIndex >= 0 && (
        <ColorEditorDialog
          key={editorSwatch.id}
          swatch={editorSwatch}
          index={editorIndex}
          total={swatches.length}
          showColorNames={preferences.showColorNames}
          onApply={(hex, step) => handleColorEditorApply(editorSwatch.id, hex, step)}
          onClose={handleColorEditorClose}
        />
      )}

      {extractRequest && (
        <ExtractImageDialog
          key={extractRequest.id}
          initialFile={extractRequest.file}
          swatches={swatches}
          onClose={handleExtractClose}
          onApply={handleExtractApply}
        />
      )}

      <div className="toast-region" role="status" aria-live="polite" aria-atomic="true">
        {toast && (
          <div key={toast.id} className="toast">
            <span className="toast__dot" aria-hidden="true" />
            <span>{toast.message}</span>
          </div>
        )}
      </div>
    </div>
  )
}

export default App
