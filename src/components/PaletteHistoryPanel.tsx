import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { History as HistoryIcon, Trash2, X } from 'lucide-react'
import { PALETTE_HISTORY_LIMIT } from '../config'
import type { PaletteSettings } from '../lib/harmonies'
import { harmonyLabel, moodLabel } from '../lib/insights'
import {
  formatHistoryAbsoluteTime,
  formatHistoryIsoTime,
  formatRelativeHistoryTime,
  historyRecordMatchesPalette,
  type PaletteHistoryRecord,
} from '../lib/paletteHistory'

/** DOM id shared with the toolbar trigger's aria-controls. */
export const HISTORY_SIDEBAR_ID = 'palette-history-sidebar'

interface PaletteHistoryPanelProps {
  entries: readonly PaletteHistoryRecord[]
  colors: readonly string[]
  settings: PaletteSettings
  onSelectEntry: (entry: PaletteHistoryRecord) => void
  onDeleteEntry: (id: string) => void
  onClearHistory: () => void
  onClose: () => void
  triggerRef: RefObject<HTMLButtonElement | null>
}

export function PaletteHistoryPanel({
  entries,
  colors,
  settings,
  onSelectEntry,
  onDeleteEntry,
  onClearHistory,
  onClose,
  triggerRef,
}: PaletteHistoryPanelProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const panelRef = useRef<HTMLElement>(null)
  const [confirmingClear, setConfirmingClear] = useState(false)
  const [now] = useState(() => Date.now())
  const showConfirm = confirmingClear && entries.length > 0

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

  return (
    <aside
      id={HISTORY_SIDEBAR_ID}
      ref={panelRef}
      className="insights-sidebar history-sidebar"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="insights-panel__header history-panel__header">
        <div className="insights-panel__heading">
          <h2 id={titleId} className="insights-panel__title">
            Palette history
          </h2>
          <p className="insights-panel__subtitle">
            {entries.length === 0
              ? 'Saved palettes appear here'
              : `${entries.length} saved ${entries.length === 1 ? 'palette' : 'palettes'} · newest first`}
          </p>
        </div>
        <button
          type="button"
          className="insights-panel__close"
          onClick={handleClose}
          aria-label="Close palette history"
        >
          <X size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </header>

      <div className="history-panel__body">
        {entries.length === 0 ? (
          <div className="history-empty">
            <span className="history-empty__icon" aria-hidden="true">
              <HistoryIcon size={22} strokeWidth={1.9} />
            </span>
            <h3 className="history-empty__title">No palette history yet</h3>
            <p className="history-empty__hint">
              Palettes you generate, edit, extract, adjust, add, or remove colors from are
              saved here automatically.
            </p>
          </div>
        ) : (
          <ol className="history-list" aria-label="Saved palettes">
            {entries.map((entry) => {
              const isCurrent = historyRecordMatchesPalette(entry, colors, settings)
              const absolute = formatHistoryAbsoluteTime(entry.createdAt)
              const relative = formatRelativeHistoryTime(entry.createdAt, now)
              const iso = formatHistoryIsoTime(entry.createdAt)
              const hexList = entry.colors.join(' ')
              const labelBase = `${absolute} (${hexList})`
              return (
                <li
                  key={entry.id}
                  className={`history-entry${isCurrent ? ' is-current' : ''}`}
                >
                  <article
                    className="history-entry__card"
                    aria-label={`Palette from ${labelBase}${isCurrent ? ', current' : ''}`}
                  >
                    <div className="history-entry__head">
                      <span className="history-entry__modes">
                        {harmonyLabel(entry.harmony)} · {moodLabel(entry.mood)}
                      </span>
                      {isCurrent && (
                        <span className="history-entry__badge">Current</span>
                      )}
                    </div>

                    <div className="history-entry__swatches" aria-hidden="true">
                      {entry.colors.map((hex, index) => (
                        <span
                          key={`${hex}-${index}`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>

                    <p className="history-entry__hexes">{hexList}</p>

                    <div className="history-entry__foot">
                      <div className="history-entry__time">
                        <time dateTime={iso}>{relative}</time>
                        <span className="history-entry__absolute">{absolute}</span>
                      </div>
                      <div className="history-entry__actions">
                        <button
                          type="button"
                          className="history-entry__button"
                          onClick={() => onSelectEntry(entry)}
                          disabled={isCurrent}
                          aria-label={`Select palette from ${labelBase}${isCurrent ? ' (current)' : ''}`}
                          title={
                            isCurrent ? 'This palette is already active' : 'Restore this palette'
                          }
                        >
                          Select
                        </button>
                        <button
                          type="button"
                          className="history-entry__icon-button"
                          onClick={() => onDeleteEntry(entry.id)}
                          aria-label={`Delete palette from ${labelBase}`}
                          title="Delete from history"
                        >
                          <Trash2 size={15} strokeWidth={2.1} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                </li>
              )
            })}
          </ol>
        )}
      </div>

      <footer className="insights-panel__footer history-panel__footer">
        {showConfirm ? (
          <div className="history-clear-confirm" role="group" aria-label="Confirm clear history">
            <span className="history-clear-confirm__text">
              {`Clear all ${entries.length} saved ${entries.length === 1 ? 'palette' : 'palettes'}? This can't be undone.`}
            </span>
            <div className="history-clear-confirm__actions">
              <button
                type="button"
                className="history-button"
                onClick={() => setConfirmingClear(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="history-button history-button--danger"
                onClick={() => {
                  onClearHistory()
                  setConfirmingClear(false)
                }}
              >
                Clear all
              </button>
            </div>
          </div>
        ) : (
          <>
            <span className="insights-panel__footnote">
              {entries.length === 0
                ? 'No saved palettes'
                : `${entries.length} of ${PALETTE_HISTORY_LIMIT} saved locally`}
            </span>
            <button
              type="button"
              className="history-clear-button"
              onClick={() => setConfirmingClear(true)}
              disabled={entries.length === 0}
            >
              Clear all
            </button>
          </>
        )}
      </footer>
    </aside>
  )
}
