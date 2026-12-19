import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, RefObject } from 'react'
import { Download, Pencil, Search, Star, Trash2, Upload, X } from 'lucide-react'
import {
  favoriteMatchesPalette,
  filterFavoriteEntries,
  parseFavoritesJson,
  serializeFavorites,
  type FavoritePalette,
} from '../lib/favorites'
import type { PaletteSettings } from '../lib/harmonies'
import { harmonyLabel, moodLabel } from '../lib/insights'
import {
  formatHistoryAbsoluteTime,
  formatHistoryIsoTime,
  formatRelativeHistoryTime,
} from '../lib/paletteHistory'

/** DOM id shared with the toolbar trigger's aria-controls. */
export const FAVORITES_SIDEBAR_ID = 'palette-favorites-sidebar'

interface PaletteFavoritesPanelProps {
  favorites: readonly FavoritePalette[]
  colors: readonly string[]
  settings: PaletteSettings
  onSave: (input: { name: string; tags: string }) => void
  onUpdate: (id: string, patch: { name: string; tags: string }) => void
  onDelete: (id: string) => void
  onRestore: (favorite: FavoritePalette) => void
  onImport: (entries: FavoritePalette[]) => void
  onClose: () => void
  onNotify: (message: string) => void
  triggerRef: RefObject<HTMLButtonElement | null>
}

function favoriteDisplayName(favorite: Pick<FavoritePalette, 'name'>): string {
  return favorite.name.trim() || 'Untitled palette'
}

function downloadFavorites(entries: readonly FavoritePalette[]): void {
  const json = serializeFavorites(entries)
  let url: string
  let shouldRevoke = false
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    shouldRevoke = true
  } else {
    url = `data:application/json;charset=utf-8,${encodeURIComponent(json)}`
  }
  const link = document.createElement('a')
  link.href = url
  link.download = 'colorslop-favorites.json'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  if (shouldRevoke && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url)
  }
}

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read file'))
    reader.readAsText(file)
  })
}

export function PaletteFavoritesPanel({
  favorites,
  colors,
  settings,
  onSave,
  onUpdate,
  onDelete,
  onRestore,
  onImport,
  onClose,
  onNotify,
  triggerRef,
}: PaletteFavoritesPanelProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const nameInputId = `${baseId}-save-name`
  const tagsInputId = `${baseId}-save-tags`
  const panelRef = useRef<HTMLElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [now] = useState(() => Date.now())
  const [name, setName] = useState('')
  const [tags, setTags] = useState('')
  const [query, setQuery] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editTags, setEditTags] = useState('')

  const currentFavorite = favorites.find((favorite) =>
    favoriteMatchesPalette(favorite, colors, settings),
  )
  const filtered = filterFavoriteEntries(favorites, query)
  const hasQuery = query.trim().length > 0

  // Focus the scrollable sidebar when it opens.
  useEffect(() => {
    panelRef.current?.focus()
  }, [])

  const handleClose = useCallback(() => {
    onClose()
    triggerRef.current?.focus()
  }, [onClose, triggerRef])

  // Escape closes the sidebar when focus is inside it, on its trigger, or on
  // the page itself. Pickers and other layers keep their own Escape.
  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target
      const isRelevant =
        target instanceof Node &&
        (panelRef.current?.contains(target) === true ||
          triggerRef.current === target ||
          target === document.body)
      if (!isRelevant) return
      event.preventDefault()
      event.stopPropagation()
      handleClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [handleClose, triggerRef])

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSave({ name: name.trim(), tags: tags.trim() })
    setName('')
    setTags('')
  }

  const beginEdit = (favorite: FavoritePalette) => {
    setEditingId(favorite.id)
    setEditName(favorite.name)
    setEditTags(favorite.tags.join(', '))
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditName('')
    setEditTags('')
  }

  const submitEdit = (event: FormEvent<HTMLFormElement>, id: string) => {
    event.preventDefault()
    onUpdate(id, { name: editName.trim(), tags: editTags.trim() })
    cancelEdit()
  }

  const handleExport = () => {
    try {
      downloadFavorites(favorites)
      onNotify('Favorites exported')
    } catch {
      onNotify("Couldn't export favorites")
    }
  }

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const raw = await readFileText(file)
      const parsed = parseFavoritesJson(raw)
      if (!parsed.ok) {
        onNotify(`Couldn't import favorites: ${parsed.error}`)
        return
      }
      onImport(parsed.entries)
      if (parsed.entries.length === 0) {
        onNotify('No favorites found in that file')
      } else {
        onNotify(
          parsed.entries.length === 1
            ? 'Favorites imported'
            : `Favorites imported (${parsed.entries.length})`,
        )
      }
    } catch {
      onNotify("Couldn't read that favorites file")
    }
  }

  const footerCount =
    favorites.length === 0
      ? 'No saved favorites'
      : hasQuery
        ? `${filtered.length} of ${favorites.length} shown`
        : `${favorites.length} ${favorites.length === 1 ? 'favorite' : 'favorites'} saved locally`

  return (
    <aside
      id={FAVORITES_SIDEBAR_ID}
      ref={panelRef}
      className="insights-sidebar favorites-sidebar"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="insights-panel__header favorites-panel__header">
        <div className="insights-panel__heading">
          <h2 id={titleId} className="insights-panel__title">
            Palette favorites
          </h2>
          <p className="insights-panel__subtitle">
            {favorites.length === 0
              ? 'Saved palettes appear here'
              : `${favorites.length} saved ${favorites.length === 1 ? 'palette' : 'palettes'} · curated by you`}
          </p>
        </div>
        <button
          type="button"
          className="insights-panel__close"
          onClick={handleClose}
          aria-label="Close palette favorites"
        >
          <X size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </header>

      <div className="favorites-panel__body">
        {currentFavorite ? (
          <div className="favorite-saved-banner" aria-live="polite">
            <span className="favorite-saved-banner__icon" aria-hidden="true">
              <Star size={16} strokeWidth={2.1} fill="currentColor" />
            </span>
            <div className="favorite-saved-banner__copy">
              <p className="favorite-saved-banner__title">Current palette is saved</p>
              <p className="favorite-saved-banner__name">
                {favoriteDisplayName(currentFavorite)}
              </p>
            </div>
            <button
              type="button"
              className="favorite-button"
              onClick={() => onDelete(currentFavorite.id)}
              title="Remove current palette from favorites"
            >
              Remove
            </button>
          </div>
        ) : (
          editingId === null && (
            <form className="favorite-save-form" onSubmit={handleSave}>
              <div className="favorite-save-form__heading">
                <span className="favorite-save-form__icon" aria-hidden="true">
                  <Star size={15} strokeWidth={2.1} />
                </span>
                <div>
                  <h3 className="favorite-save-form__title">Save current palette</h3>
                  <p className="favorite-save-form__hint">
                    Add an optional name and comma-separated tags.
                  </p>
                </div>
              </div>
              <div className="favorite-field">
                <label htmlFor={nameInputId} className="favorite-field__label">
                  Name <span>(optional)</span>
                </label>
                <input
                  id={nameInputId}
                  className="favorite-input"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Sunset trio"
                  maxLength={80}
                  autoComplete="off"
                />
              </div>
              <div className="favorite-field">
                <label htmlFor={tagsInputId} className="favorite-field__label">
                  Tags <span>(optional, comma separated)</span>
                </label>
                <input
                  id={tagsInputId}
                  className="favorite-input"
                  type="text"
                  value={tags}
                  onChange={(event) => setTags(event.target.value)}
                  placeholder="e.g. warm, sunset, brand"
                  maxLength={160}
                  autoComplete="off"
                />
              </div>
              <button type="submit" className="favorite-save-button">
                <Star size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>Save to favorites</span>
              </button>
            </form>
          )
        )}

        {favorites.length > 0 && (
          <div className="favorite-search">
            <Search size={15} strokeWidth={2.1} aria-hidden="true" />
            <input
              type="search"
              className="favorite-search__input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search favorites"
              placeholder="Search name, tags, or hex"
              autoComplete="off"
            />
            {hasQuery && (
              <button
                type="button"
                className="favorite-search__clear"
                onClick={() => setQuery('')}
                aria-label="Clear favorite search"
              >
                <X size={13} strokeWidth={2.4} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {favorites.length === 0 ? (
          <div className="favorites-empty">
            <span className="favorites-empty__icon" aria-hidden="true">
              <Star size={22} strokeWidth={1.9} />
            </span>
            <h3 className="favorites-empty__title">No favorites yet</h3>
            <p className="favorites-empty__hint">
              Save the current palette with an optional name and tags to keep it here.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="favorites-empty">
            <span className="favorites-empty__icon" aria-hidden="true">
              <Search size={22} strokeWidth={1.9} />
            </span>
            <h3 className="favorites-empty__title">No favorites match</h3>
            <p className="favorites-empty__hint">
              Try a different name, tag, or hex code.
            </p>
            <button
              type="button"
              className="favorite-button"
              onClick={() => setQuery('')}
            >
              Clear search
            </button>
          </div>
        ) : (
          <ol className="favorites-list" aria-label="Saved favorite palettes">
            {filtered.map((favorite) => {
              const isCurrent = favoriteMatchesPalette(favorite, colors, settings)
              const displayName = favoriteDisplayName(favorite)
              const hexList = favorite.colors.join(' ')
              const absolute = formatHistoryAbsoluteTime(favorite.createdAt)
              const relative = formatRelativeHistoryTime(favorite.createdAt, now)
              const iso = formatHistoryIsoTime(favorite.createdAt)
              const editNameId = `${baseId}-edit-name-${favorite.id}`
              const editTagsId = `${baseId}-edit-tags-${favorite.id}`

              return (
                <li
                  key={favorite.id}
                  className={`favorite-card${isCurrent ? ' is-current' : ''}`}
                >
                  <article
                    className="favorite-card__inner"
                    aria-label={`Favorite ${displayName}: ${hexList}${isCurrent ? ', current' : ''}`}
                  >
                    {editingId === favorite.id ? (
                      <form
                        className="favorite-edit-form"
                        onSubmit={(event) => submitEdit(event, favorite.id)}
                      >
                        <div className="favorite-field">
                          <label htmlFor={editNameId} className="favorite-field__label">
                            Edit name <span>(optional)</span>
                          </label>
                          <input
                            id={editNameId}
                            className="favorite-input"
                            type="text"
                            value={editName}
                            onChange={(event) => setEditName(event.target.value)}
                            placeholder="Untitled palette"
                            maxLength={80}
                            autoComplete="off"
                            autoFocus
                          />
                        </div>
                        <div className="favorite-field">
                          <label htmlFor={editTagsId} className="favorite-field__label">
                            Edit tags <span>(comma separated)</span>
                          </label>
                          <input
                            id={editTagsId}
                            className="favorite-input"
                            type="text"
                            value={editTags}
                            onChange={(event) => setEditTags(event.target.value)}
                            placeholder="e.g. warm, sunset"
                            maxLength={160}
                            autoComplete="off"
                          />
                        </div>
                        <div className="favorite-card__actions">
                          <button
                            type="submit"
                            className="favorite-button favorite-button--primary"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="favorite-button"
                            onClick={cancelEdit}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="favorite-card__head">
                          <div className="favorite-card__title">
                            <Star
                              size={14}
                              strokeWidth={2.1}
                              aria-hidden="true"
                              fill={isCurrent ? 'currentColor' : 'none'}
                            />
                            <h3 className="favorite-card__name">{displayName}</h3>
                          </div>
                          {isCurrent && (
                            <span className="favorite-card__badge">Current</span>
                          )}
                        </div>

                        {favorite.tags.length > 0 && (
                          <ul className="favorite-card__tags">
                            {favorite.tags.map((tag) => (
                              <li key={tag}>{tag}</li>
                            ))}
                          </ul>
                        )}

                        <div className="favorite-card__swatches" aria-hidden="true">
                          {favorite.colors.map((hex, index) => (
                            <span key={`${hex}-${index}`} style={{ backgroundColor: hex }} />
                          ))}
                        </div>
                        <p className="favorite-card__hexes">{hexList}</p>

                        <div className="favorite-card__meta">
                          <span className="favorite-card__modes">
                            {harmonyLabel(favorite.harmony)} · {moodLabel(favorite.mood)}
                          </span>
                          <time dateTime={iso} title={absolute}>
                            {relative}
                          </time>
                        </div>

                        <div className="favorite-card__actions">
                          <button
                            type="button"
                            className="favorite-button favorite-button--primary"
                            onClick={() => onRestore(favorite)}
                            disabled={isCurrent}
                            title={
                              isCurrent
                                ? 'This palette is already active'
                                : 'Restore this saved palette'
                            }
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            className="favorite-button"
                            onClick={() => beginEdit(favorite)}
                            title={`Rename ${displayName}`}
                          >
                            <Pencil size={13} strokeWidth={2.2} aria-hidden="true" />
                            <span>Rename</span>
                          </button>
                          <button
                            type="button"
                            className="favorite-icon-button"
                            onClick={() => onDelete(favorite.id)}
                            aria-label={`Delete favorite ${displayName} (${hexList})`}
                            title="Delete favorite"
                          >
                            <Trash2 size={15} strokeWidth={2.1} aria-hidden="true" />
                          </button>
                        </div>
                      </>
                    )}
                  </article>
                </li>
              )
            })}
          </ol>
        )}
      </div>

      <footer className="insights-panel__footer favorites-panel__footer">
        <span className="insights-panel__footnote">{footerCount}</span>
        <div className="favorites-panel__tools">
          <button
            type="button"
            className="favorite-tool-button"
            onClick={handleExport}
            disabled={favorites.length === 0}
            title="Download favorites as JSON"
          >
            <Download size={13} strokeWidth={2.2} aria-hidden="true" />
            <span>Export</span>
          </button>
          <button
            type="button"
            className="favorite-tool-button"
            onClick={() => fileInputRef.current?.click()}
            title="Import favorites from JSON"
          >
            <Upload size={13} strokeWidth={2.2} aria-hidden="true" />
            <span>Import</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="favorite-import-input"
            aria-label="Import favorites file"
            tabIndex={-1}
            onChange={handleImportFile}
          />
        </div>
      </footer>
    </aside>
  )
}
