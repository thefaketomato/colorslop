import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type {
  ChangeEvent,
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  SyntheticEvent,
  MouseEvent as ReactMouseEvent,
} from 'react'
import { FileJson, X } from 'lucide-react'
import { copyText } from '../lib/clipboard'
import { downloadBlobFile, downloadTextFile, readFileText } from '../lib/download'
import {
  summarizeFavoriteMerge,
  type FavoritePalette,
} from '../lib/favorites'
import {
  HARMONY_OPTIONS,
  MOOD_OPTIONS,
  type PaletteSettings,
} from '../lib/harmonies'
import {
  summarizeHistoryMerge,
  type PaletteHistoryRecord,
} from '../lib/paletteHistory'
import { renderPaletteCardPng } from '../lib/paletteCardPng'
import {
  DEFAULT_EXPORT_SELECTION,
  EXPORT_ENTITIES,
  EXPORT_FILENAMES,
  buildPaletteCardSvg,
  createPaletteData,
  formatAllHex,
  formatPaletteCss,
  getExportKind,
  parseExportFile,
  serializeSelectedJson,
  type ExportEntity,
  type ExportSelection,
  type ImportSection,
  type PaletteData,
  type ParsedImportFile,
} from '../lib/paletteExport'
import { buildPaletteUrl } from '../lib/urlState'

interface ExportImportDialogProps {
  colors: readonly string[]
  settings: PaletteSettings
  anchorIndex: number | null
  favorites: readonly FavoritePalette[]
  history: readonly PaletteHistoryRecord[]
  onImportPalette: (palette: PaletteData) => boolean
  onImportFavorites: (entries: FavoritePalette[]) => void
  onImportHistory: (entries: PaletteHistoryRecord[]) => void
  onNotify: (message: string) => void
  onClose: () => void
}

type DialogTab = 'export' | 'import'
type ExportFormat = 'json' | 'css' | 'card'

interface DialogStatus {
  tone: 'info' | 'error'
  message: string
}

const EMPTY_IMPORT_SELECTION: Record<ExportEntity, boolean> = {
  palette: false,
  favorites: false,
  history: false,
}

function harmonyLabel(mode: PaletteData['harmony']): string {
  return HARMONY_OPTIONS.find((option) => option.id === mode)?.label ?? mode
}

function moodLabel(mode: PaletteData['mood']): string {
  return MOOD_OPTIONS.find((option) => option.id === mode)?.label ?? mode
}

function joinParts(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`
}

function sectionImportable(entity: ExportEntity, section: ImportSection<unknown> | undefined): boolean {
  if (!section || section.status !== 'valid') return false
  if (entity === 'palette') return true
  return Array.isArray(section.data) && section.data.length > 0
}

function formatImportKind(format: ParsedImportFile['format']): string {
  switch (format) {
    case 'backup':
      return 'combined backup'
    case 'palette':
      return 'palette file'
    case 'favorites':
      return 'favorites file'
    case 'history':
      return 'history file'
    default:
      return 'file'
  }
}

/**
 * Modal hub for sharing/copying the current palette, exporting palette data,
 * and importing palette, favorites, and/or history selections. All copy,
 * download, validation, and file work stays client-side.
 */
export function ExportImportDialog({
  colors,
  settings,
  anchorIndex,
  favorites,
  history,
  onImportPalette,
  onImportFavorites,
  onImportHistory,
  onNotify,
  onClose,
}: ExportImportDialogProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const descriptionId = `${baseId}-description`
  const exportTabId = `${baseId}-tab-export`
  const importTabId = `${baseId}-tab-import`
  const exportPanelId = `${baseId}-panel-export`
  const importPanelId = `${baseId}-panel-import`
  const exportHeadingId = `${baseId}-export-heading`
  const formatHeadingId = `${baseId}-format-heading`
  const fileInputId = `${baseId}-import-file`
  const pasteId = `${baseId}-import-paste`
  const statusId = `${baseId}-status`
  const dialogRef = useRef<HTMLDialogElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const tabRefs = useRef<Record<DialogTab, HTMLButtonElement | null>>({
    export: null,
    import: null,
  })
  const formatRefs = useRef<Record<ExportFormat, HTMLButtonElement | null>>({
    json: null,
    css: null,
    card: null,
  })

  const [tab, setTab] = useState<DialogTab>('export')
  const [selection, setSelection] = useState<ExportSelection>({ ...DEFAULT_EXPORT_SELECTION })
  const [format, setFormat] = useState<ExportFormat>('json')
  const [status, setStatus] = useState<DialogStatus | null>(null)
  const [busy, setBusy] = useState<'png' | null>(null)
  const [parsedImport, setParsedImport] = useState<ParsedImportFile | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [importSelection, setImportSelection] =
    useState<Record<ExportEntity, boolean>>(EMPTY_IMPORT_SELECTION)
  const [pasteText, setPasteText] = useState('')
  const [dragOver, setDragOver] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog) {
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal()
      } else {
        dialog.setAttribute('open', '')
      }
    }

    const preventFileNavigation = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    }
    window.addEventListener('dragover', preventFileNavigation)
    window.addEventListener('drop', preventFileNavigation)

    return () => {
      window.removeEventListener('dragover', preventFileNavigation)
      window.removeEventListener('drop', preventFileNavigation)
      if (dialog && typeof dialog.close === 'function' && dialog.open) {
        dialog.close()
      }
    }
  }, [])

  const closeDialog = useCallback(() => {
    const dialog = dialogRef.current
    if (dialog && typeof dialog.close === 'function' && dialog.open) {
      dialog.close()
    }
    onClose()
  }, [onClose])

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault()
    closeDialog()
  }

  const handleBackdropClick = (event: ReactMouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) closeDialog()
  }

  const showStatus = useCallback((tone: DialogStatus['tone'], message: string) => {
    setStatus({ tone, message })
  }, [])

  const paletteData = createPaletteData(colors, settings, anchorIndex)
  const source = { palette: paletteData, favorites, history }
  const exportKind = getExportKind(selection)
  const paletteOnly = exportKind === 'palette'
  const effectiveFormat: ExportFormat = paletteOnly ? format : 'json'
  const selectedJson = serializeSelectedJson(selection, source)
  const cssContent = paletteOnly ? formatPaletteCss(paletteData) : ''
  const cardSvg = paletteOnly ? buildPaletteCardSvg(paletteData) : ''
  const previewText =
    effectiveFormat === 'css'
      ? cssContent
      : effectiveFormat === 'card'
        ? ''
        : (selectedJson?.content ?? '')

  const summaryMode = `${harmonyLabel(paletteData.harmony)} · ${moodLabel(paletteData.mood)}`

  const switchTab = (next: DialogTab) => {
    setTab(next)
    setStatus(null)
  }

  const handleTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, current: DialogTab) => {
    let next: DialogTab
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        next = current === 'export' ? 'import' : 'export'
        break
      case 'Home':
        next = 'export'
        break
      case 'End':
        next = 'import'
        break
      default:
        return
    }
    event.preventDefault()
    switchTab(next)
    tabRefs.current[next]?.focus()
  }

  const handleFormatKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    current: ExportFormat,
  ) => {
    const order: ExportFormat[] = ['json', 'css', 'card']
    const index = order.indexOf(current)
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % order.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + order.length) % order.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = order.length - 1
    if (nextIndex === null) return
    event.preventDefault()
    const next = order[nextIndex]
    setFormat(next)
    setStatus(null)
    formatRefs.current[next]?.focus()
  }

  const setEntitySelected = (entity: ExportEntity, checked: boolean) => {
    setStatus(null)
    setSelection((current) => ({ ...current, [entity]: checked }))
  }

  const selectAll = () => {
    setStatus(null)
    setSelection({
      palette: true,
      favorites: favorites.length > 0,
      history: history.length > 0,
    })
  }

  const clearSelection = () => {
    setStatus(null)
    setSelection({ palette: false, favorites: false, history: false })
  }

  const copyWithStatus = async (text: string, successMessage: string) => {
    const ok = await copyText(text)
    if (ok) showStatus('info', successMessage)
    else showStatus('error', "Couldn't copy to the clipboard. Select the preview text and copy it manually.")
  }

  const handleCopyLink = async () => {
    let url = window.location.href
    try {
      url = buildPaletteUrl(
        window.location.href,
        paletteData.colors,
        { harmony: paletteData.harmony, mood: paletteData.mood },
        paletteData.anchorIndex,
      )
    } catch {
      // Fall back to the current address if URL construction is unavailable.
    }
    await copyWithStatus(url, 'Palette link copied')
  }

  const handleCopyAllHex = async () => {
    await copyWithStatus(formatAllHex(paletteData.colors), 'All hex codes copied')
  }

  const handleCopySelectedJson = async () => {
    if (!selectedJson) return
    await copyWithStatus(
      selectedJson.content,
      selectedJson.kind === 'palette'
        ? 'Palette JSON copied'
        : selectedJson.kind === 'favorites'
          ? 'Favorites JSON copied'
          : selectedJson.kind === 'history'
            ? 'History JSON copied'
            : 'Backup JSON copied',
    )
  }

  const handleCopyCss = async () => {
    if (!paletteOnly) return
    await copyWithStatus(cssContent, 'CSS copied')
  }

  const handleDownloadSelectedJson = () => {
    if (!selectedJson) return
    try {
      downloadTextFile(selectedJson.filename, selectedJson.content, 'application/json')
      showStatus('info', `Downloaded ${selectedJson.filename}`)
    } catch {
      showStatus('error', `Couldn't download ${selectedJson.filename}`)
    }
  }

  const handleDownloadCss = () => {
    if (!paletteOnly) return
    try {
      downloadTextFile(EXPORT_FILENAMES.paletteCss, cssContent, 'text/css')
      showStatus('info', `Downloaded ${EXPORT_FILENAMES.paletteCss}`)
    } catch {
      showStatus('error', `Couldn't download ${EXPORT_FILENAMES.paletteCss}`)
    }
  }

  const handleDownloadSvg = () => {
    if (!paletteOnly) return
    try {
      downloadTextFile(EXPORT_FILENAMES.paletteSvg, cardSvg, 'image/svg+xml')
      showStatus('info', `Downloaded ${EXPORT_FILENAMES.paletteSvg}`)
    } catch {
      showStatus('error', `Couldn't download ${EXPORT_FILENAMES.paletteSvg}`)
    }
  }

  const handleDownloadPng = async () => {
    if (!paletteOnly) return
    setBusy('png')
    try {
      const blob = await renderPaletteCardPng(cardSvg)
      downloadBlobFile(EXPORT_FILENAMES.palettePng, blob)
      showStatus('info', `Downloaded ${EXPORT_FILENAMES.palettePng}`)
    } catch {
      showStatus('error', `Couldn't download ${EXPORT_FILENAMES.palettePng}`)
    } finally {
      setBusy(null)
    }
  }

  const resetImport = useCallback(() => {
    setImportError(null)
    setParsedImport(null)
    setImportSelection({ ...EMPTY_IMPORT_SELECTION })
    setPasteText('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [])

  const loadImportRaw = useCallback(
    (raw: string) => {
      setStatus(null)
      const parsed = parseExportFile(raw)
      if (!parsed.ok) {
        setParsedImport(null)
        setImportSelection({ ...EMPTY_IMPORT_SELECTION })
        setImportError(parsed.error)
        return
      }
      setImportError(null)
      setParsedImport(parsed.parsed)
      setImportSelection({
        palette: parsed.parsed.sections.palette?.status === 'valid',
        favorites: sectionImportable('favorites', parsed.parsed.sections.favorites),
        history: sectionImportable('history', parsed.parsed.sections.history),
      })
    },
    [],
  )

  const readImportFile = useCallback(
    async (file: File | null | undefined) => {
      if (!file) return
      try {
        const raw = await readFileText(file)
        loadImportRaw(raw)
      } catch {
        setParsedImport(null)
        setImportSelection({ ...EMPTY_IMPORT_SELECTION })
        setImportError("Couldn't read that file.")
      }
    },
    [loadImportRaw],
  )

  const handleImportFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    void readImportFile(file)
  }

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setDragOver(false)
    const file = event.dataTransfer.files?.[0]
    if (!file) {
      setImportError('Drop a JSON file to import.')
      return
    }
    void readImportFile(file)
  }

  const toggleImportSection = (entity: ExportEntity, checked: boolean) => {
    setImportSelection((current) => ({ ...current, [entity]: checked }))
  }

  const canImport = Boolean(
    parsedImport &&
      EXPORT_ENTITIES.some(
        (entity) =>
          importSelection[entity] &&
          sectionImportable(entity, parsedImport.sections[entity]),
      ),
  )

  const handleApplyImport = () => {
    if (!parsedImport) return
    const sections = parsedImport.sections
    const importedParts: string[] = []
    if (importSelection.palette && sections.palette?.status === 'valid') {
      onImportPalette(sections.palette.data)
      importedParts.push('palette')
    }
    if (importSelection.favorites && sectionImportable('favorites', sections.favorites)) {
      if (sections.favorites?.status === 'valid') {
        onImportFavorites(sections.favorites.data)
        importedParts.push('favorites')
      }
    }
    if (importSelection.history && sectionImportable('history', sections.history)) {
      if (sections.history?.status === 'valid') {
        onImportHistory(sections.history.data)
        importedParts.push('history')
      }
    }
    if (importedParts.length === 0) return
    onClose()
    onNotify(`Imported ${joinParts(importedParts)}`)
  }

  const hasAnyValidImport =
    parsedImport !== null &&
    EXPORT_ENTITIES.some((entity) => sectionImportable(entity, parsedImport.sections[entity]))

  const renderImportSection = (
    entity: ExportEntity,
    title: string,
    section: ImportSection<unknown> | undefined,
  ) => {
    if (!section) return null
    if (section.status === 'invalid') {
      return (
        <div key={entity} className="import-section import-section--invalid" role="alert">
          <strong>{title}</strong>: {section.error}
        </div>
      )
    }
    const importable = sectionImportable(entity, section)
    return (
      <div key={entity} className="import-section">
        <label className="import-section__select">
          <input
            type="checkbox"
            aria-label={`Import ${title.toLowerCase()}`}
            checked={importSelection[entity] && importable}
            disabled={!importable}
            onChange={(event) => toggleImportSection(entity, event.currentTarget.checked)}
          />
          <span className="import-section__title">{title}</span>
        </label>

        {entity === 'palette' && section.status === 'valid' && (
          <>
            <div className="import-section__swatches" aria-hidden="true">
              {(section.data as PaletteData).colors.map((hex, index) => (
                <span
                  key={`${hex}-${index}`}
                  className="import-section__swatch"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <p className="import-section__meta">
              {(section.data as PaletteData).colors.length} colors ·{' '}
              {harmonyLabel((section.data as PaletteData).harmony)} ·{' '}
              {moodLabel((section.data as PaletteData).mood)}
              {(section.data as PaletteData).anchorIndex !== null
                ? ` · anchor Color ${((section.data as PaletteData).anchorIndex ?? 0) + 1}`
                : ''}
            </p>
          </>
        )}

        {entity === 'favorites' && section.status === 'valid' && (
          <ImportFavoritesPreview
            incoming={section.data as FavoritePalette[]}
            existing={favorites}
            skipped={section.skipped}
          />
        )}

        {entity === 'history' && section.status === 'valid' && (
          <ImportHistoryPreview
            incoming={section.data as PaletteHistoryRecord[]}
            existing={history}
            skipped={section.skipped}
          />
        )}
      </div>
    )
  }

  const enabledFormats: ExportFormat[] = ['json', 'css', 'card']
  const formatLabel: Record<ExportFormat, string> = {
    json: 'JSON',
    css: 'CSS',
    card: 'Palette card',
  }

  const selectedEntityCount = EXPORT_ENTITIES.filter((entity) => selection[entity]).length

  return (
    <dialog
      ref={dialogRef}
      className="export-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={handleCancel}
      onClick={handleBackdropClick}
    >
      <div className="export-dialog__panel">
        <header className="export-dialog__header">
          <div className="export-dialog__heading">
            <h2 id={titleId} className="export-dialog__title">
              Export &amp; import
            </h2>
            <p id={descriptionId} className="export-dialog__subtitle">
              Copy, save, or restore your palette, favorites, and palette history. Files
              stay on this device.
            </p>
          </div>
          <button
            type="button"
            className="export-dialog__close"
            onClick={closeDialog}
            aria-label="Close export and import"
            title="Close"
          >
            <X size={18} strokeWidth={2.3} aria-hidden="true" />
          </button>
        </header>

        <div className="export-dialog__tabs" role="tablist" aria-label="Export and import">
          <button
            ref={(node) => {
              tabRefs.current.export = node
            }}
            id={exportTabId}
            type="button"
            role="tab"
            aria-selected={tab === 'export'}
            aria-controls={exportPanelId}
            tabIndex={tab === 'export' ? 0 : -1}
            className={`export-dialog__tab${tab === 'export' ? ' is-selected' : ''}`}
            onClick={() => switchTab('export')}
            onKeyDown={(event) => handleTabKeyDown(event, 'export')}
          >
            Export
          </button>
          <button
            ref={(node) => {
              tabRefs.current.import = node
            }}
            id={importTabId}
            type="button"
            role="tab"
            aria-selected={tab === 'import'}
            aria-controls={importPanelId}
            tabIndex={tab === 'import' ? 0 : -1}
            className={`export-dialog__tab${tab === 'import' ? ' is-selected' : ''}`}
            onClick={() => switchTab('import')}
            onKeyDown={(event) => handleTabKeyDown(event, 'import')}
          >
            Import
          </button>
        </div>

        <div className="export-dialog__body">
          {tab === 'export' ? (
            <div
              id={exportPanelId}
              role="tabpanel"
              aria-labelledby={exportTabId}
              className="export-tab"
            >
              <div className="export-summary">
                <div className="export-summary__swatches" aria-hidden="true">
                  {paletteData.colors.map((hex, index) => (
                    <span
                      key={`${hex}-${index}`}
                      className="export-summary__swatch"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <div className="export-summary__copy">
                  <strong>
                    {paletteData.colors.length} colors · {summaryMode}
                  </strong>
                  <div className="export-summary__quick">
                    <button
                      type="button"
                      className="preferences-button preferences-button--ghost export-quick-button"
                      onClick={() => void handleCopyLink()}
                    >
                      Copy link
                    </button>
                    <button
                      type="button"
                      className="preferences-button preferences-button--ghost export-quick-button"
                      onClick={() => void handleCopyAllHex()}
                    >
                      Copy all hex
                    </button>
                  </div>
                </div>
              </div>

              <fieldset className="export-entities">
                <legend id={exportHeadingId} className="export-section-title">
                  Include in export
                </legend>
                <div className="export-entity-grid">
                  <ExportEntityOption
                    entity="palette"
                    label="Palette"
                    detail={`${paletteData.colors.length} colors · ${summaryMode}`}
                    checked={selection.palette}
                    disabled={false}
                    onChange={(checked) => setEntitySelected('palette', checked)}
                  />
                  <ExportEntityOption
                    entity="favorites"
                    label="Favorites"
                    detail={
                      favorites.length === 0
                        ? 'No saved favorites'
                        : `${favorites.length} saved ${favorites.length === 1 ? 'favorite' : 'favorites'}`
                    }
                    checked={selection.favorites}
                    disabled={favorites.length === 0}
                    onChange={(checked) => setEntitySelected('favorites', checked)}
                  />
                  <ExportEntityOption
                    entity="history"
                    label="Palette history"
                    detail={
                      history.length === 0
                        ? 'No history yet'
                        : `${history.length} ${history.length === 1 ? 'entry' : 'entries'}`
                    }
                    checked={selection.history}
                    disabled={history.length === 0}
                    onChange={(checked) => setEntitySelected('history', checked)}
                  />
                </div>
                <div className="export-entities__actions">
                  <button type="button" className="export-text-button" onClick={selectAll}>
                    Select all
                  </button>
                  <button type="button" className="export-text-button" onClick={clearSelection}>
                    Clear
                  </button>
                  <span className="export-entities__count">
                    {selectedEntityCount === 0
                      ? 'Nothing selected'
                      : `${selectedEntityCount} selected`}
                  </span>
                </div>
              </fieldset>

              {exportKind !== 'none' && (
                <>
                  {paletteOnly && (
                    <div className="export-format">
                      <span id={formatHeadingId} className="export-section-title">
                        Format
                      </span>
                      <div
                        className="export-format__tabs"
                        role="tablist"
                        aria-labelledby={formatHeadingId}
                      >
                        {enabledFormats.map((option) => (
                          <button
                            key={option}
                            ref={(node) => {
                              formatRefs.current[option] = node
                            }}
                            type="button"
                            role="tab"
                            aria-selected={format === option}
                            tabIndex={format === option ? 0 : -1}
                            className={`export-format__tab${format === option ? ' is-selected' : ''}`}
                            onClick={() => {
                              setFormat(option)
                              setStatus(null)
                            }}
                            onKeyDown={(event) => handleFormatKeyDown(event, option)}
                          >
                            {formatLabel[option]}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!paletteOnly && (
                    <p className="export-format-note">
                      {exportKind === 'backup'
                        ? 'Combined backup JSON · only selected items are included'
                        : exportKind === 'favorites'
                          ? 'Favorites JSON'
                          : 'Palette history JSON'}
                    </p>
                  )}

                  <div className="export-preview-heading">
                    <span className="export-section-title">Preview</span>
                    <span className="export-preview-filename">
                      {effectiveFormat === 'json' || !paletteOnly
                        ? (selectedJson?.filename ?? '')
                        : effectiveFormat === 'css'
                          ? EXPORT_FILENAMES.paletteCss
                          : EXPORT_FILENAMES.paletteSvg}
                    </span>
                  </div>

                  {effectiveFormat === 'card' && paletteOnly ? (
                    <div className="export-preview export-preview--card">
                      <img
                        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(cardSvg)}`}
                        alt="Palette card preview"
                      />
                    </div>
                  ) : (
                    <pre
                      className="export-preview export-preview--code"
                      tabIndex={0}
                      aria-label="Export preview"
                    >
                      <code>{previewText}</code>
                    </pre>
                  )}

                  <div className="export-actions">
                    {paletteOnly ? (
                      effectiveFormat === 'json' ? (
                        <>
                          <button
                            type="button"
                            className="preferences-button preferences-button--ghost"
                            onClick={() => void handleCopySelectedJson()}
                          >
                            Copy JSON
                          </button>
                          <button
                            type="button"
                            className="preferences-button preferences-button--primary"
                            onClick={handleDownloadSelectedJson}
                          >
                            Download JSON
                          </button>
                        </>
                      ) : effectiveFormat === 'css' ? (
                        <>
                          <button
                            type="button"
                            className="preferences-button preferences-button--ghost"
                            onClick={() => void handleCopyCss()}
                          >
                            Copy CSS
                          </button>
                          <button
                            type="button"
                            className="preferences-button preferences-button--primary"
                            onClick={handleDownloadCss}
                          >
                            Download CSS
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="preferences-button preferences-button--ghost"
                            onClick={handleDownloadSvg}
                          >
                            Download SVG
                          </button>
                          <button
                            type="button"
                            className="preferences-button preferences-button--primary"
                            onClick={() => void handleDownloadPng()}
                            disabled={busy === 'png'}
                          >
                            {busy === 'png' ? 'Preparing PNG…' : 'Download PNG'}
                          </button>
                        </>
                      )
                    ) : (
                      <>
                        <button
                          type="button"
                          className="preferences-button preferences-button--ghost"
                          onClick={() => void handleCopySelectedJson()}
                        >
                          Copy JSON
                        </button>
                        <button
                          type="button"
                          className="preferences-button preferences-button--primary"
                          onClick={handleDownloadSelectedJson}
                        >
                          {exportKind === 'favorites'
                            ? 'Download favorites'
                            : exportKind === 'history'
                              ? 'Download history'
                              : 'Download backup'}
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}

              {exportKind === 'none' && (
                <p className="export-empty-note">
                  Select at least one item above to preview and export it.
                </p>
              )}
            </div>
          ) : (
            <div
              id={importPanelId}
              role="tabpanel"
              aria-labelledby={importTabId}
              className="import-tab"
            >
              <div
                className={`import-dropzone${dragOver ? ' is-dragover' : ''}`}
                onDragEnter={(event) => {
                  event.preventDefault()
                  setDragOver(true)
                }}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
              >
                <FileJson size={26} strokeWidth={1.8} aria-hidden="true" />
                <p className="import-dropzone__title">Drop a Colorslop JSON file here</p>
                <p className="import-dropzone__hint">
                  Supports standalone palette, favorites, or history files and combined backups.
                </p>
                <button
                  type="button"
                  className="preferences-button preferences-button--ghost"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose JSON file
                </button>
                <input
                  ref={fileInputRef}
                  id={fileInputId}
                  type="file"
                  accept="application/json,.json"
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="Import JSON file"
                  onChange={handleImportFileChange}
                />
              </div>

              <details className="export-paste">
                <summary>Paste JSON instead</summary>
                <label htmlFor={pasteId} className="export-paste__label">
                  Palette data JSON
                </label>
                <textarea
                  id={pasteId}
                  className="export-paste__input"
                  rows={5}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  value={pasteText}
                  onChange={(event) => setPasteText(event.currentTarget.value)}
                  placeholder={'{\n  "version": 1,\n  "colors": ["#FF5733", "#33FF57"]\n}'}
                />
                <button
                  type="button"
                  className="preferences-button preferences-button--ghost"
                  disabled={pasteText.trim().length === 0}
                  onClick={() => loadImportRaw(pasteText)}
                >
                  Preview pasted JSON
                </button>
              </details>

              {importError && (
                <p className="import-error" role="alert">
                  {importError}
                </p>
              )}

              {parsedImport && (
                <div className="import-preview">
                  <p className="import-preview__kind">
                    Detected a {formatImportKind(parsedImport.format)}. Choose what to import:
                  </p>
                  <div className="import-sections">
                    {renderImportSection(
                      'palette',
                      'Palette',
                      parsedImport.sections.palette as ImportSection<unknown> | undefined,
                    )}
                    {renderImportSection(
                      'favorites',
                      'Favorites',
                      parsedImport.sections.favorites as ImportSection<unknown> | undefined,
                    )}
                    {renderImportSection(
                      'history',
                      'Palette history',
                      parsedImport.sections.history as ImportSection<unknown> | undefined,
                    )}
                  </div>
                  {!hasAnyValidImport && (
                    <p className="import-error" role="alert">
                      No valid palette, favorites, or history sections were found in that file.
                    </p>
                  )}
                  <div className="export-actions">
                    <button
                      type="button"
                      className="preferences-button preferences-button--ghost"
                      onClick={resetImport}
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      className="preferences-button preferences-button--primary"
                      onClick={handleApplyImport}
                      disabled={!canImport}
                    >
                      Import selected
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="export-dialog__footer">
          <p
            id={statusId}
            className={`export-dialog__status${status?.tone === 'error' ? ' is-error' : ''}`}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {status?.message ?? 'All exports are generated locally in your browser.'}
          </p>
          <button
            type="button"
            className="preferences-button preferences-button--ghost"
            onClick={closeDialog}
          >
            Close
          </button>
        </footer>
      </div>
    </dialog>
  )
}

interface ExportEntityOptionProps {
  entity: ExportEntity
  label: string
  detail: string
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}

function ExportEntityOption({
  entity,
  label,
  detail,
  checked,
  disabled,
  onChange,
}: ExportEntityOptionProps) {
  return (
    <label className={`export-entity${disabled ? ' is-disabled' : ''}`}>
      <input
        type="checkbox"
        data-entity={entity}
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span className="export-entity__text">
        <span className="export-entity__label">{label}</span>
        <span className="export-entity__detail">{detail}</span>
      </span>
    </label>
  )
}

function ImportFavoritesPreview({
  incoming,
  existing,
  skipped,
}: {
  incoming: readonly FavoritePalette[]
  existing: readonly FavoritePalette[]
  skipped: number
}) {
  const summary = summarizeFavoriteMerge(existing, incoming)
  const total = incoming.length
  return (
    <>
      <p className="import-section__meta">
        {total === 0
          ? 'No favorites in this section'
          : `${total} ${total === 1 ? 'favorite' : 'favorites'} · ${summary.added} new · ${summary.duplicates} ${summary.duplicates === 1 ? 'duplicate' : 'duplicates'}`}
        {skipped > 0 ? ` · ${skipped} skipped` : ''}
      </p>
      {total > 0 && (
        <p className="import-section__names">
          {incoming
            .slice(0, 3)
            .map((entry) => entry.name.trim() || 'Untitled palette')
            .join(', ')}
          {total > 3 ? ` +${total - 3} more` : ''}
        </p>
      )}
    </>
  )
}

function ImportHistoryPreview({
  incoming,
  existing,
  skipped,
}: {
  incoming: readonly PaletteHistoryRecord[]
  existing: readonly PaletteHistoryRecord[]
  skipped: number
}) {
  const summary = summarizeHistoryMerge(existing, incoming)
  const total = incoming.length
  return (
    <p className="import-section__meta">
      {total === 0
        ? 'No history entries in this section'
        : `${total} ${total === 1 ? 'entry' : 'entries'} · ${summary.added} new · ${summary.duplicates} ${summary.duplicates === 1 ? 'duplicate' : 'duplicates'}`}
      {skipped > 0 ? ` · ${skipped} skipped` : ''}
    </p>
  )
}
