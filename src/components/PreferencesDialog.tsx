import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, SyntheticEvent } from 'react'
import { ChevronDown, Info, Minus, Plus, RotateCcw, X } from 'lucide-react'
import { GITHUB_REPO_URL, PALETTE_LIMITS } from '../config'
import { GitHubMark } from './GitHubMark'
import {
  COLOR_NAME_COUNT,
  COLOR_NAME_LIST_FULL_URL,
  COLOR_NAME_LIST_VARIANT,
  COLOR_NAMES_REPO_URL,
} from '../lib/colorNames'
import {
  HARMONY_OPTIONS,
  MOOD_OPTIONS,
  type HarmonyMode,
  type MoodMode,
} from '../lib/harmonies'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  preferencesEqual,
  type Preferences,
} from '../lib/preferences'

interface PreferencesDialogProps {
  preferences: Preferences
  onSave: (preferences: Preferences) => void
  /** Returns true when the new palette was created and the dialog can close. */
  onCreatePalette: (preferences: Preferences) => boolean
  onClose: () => void
}

function clampCount(value: number): number {
  return Math.min(PALETTE_LIMITS.max, Math.max(PALETTE_LIMITS.min, Math.round(value)))
}

/**
 * Modal editor for generation defaults and display preferences. Changes live
 * in draft state until Save/New palette, so Cancel/Esc/backdrop never persist
 * anything. Saving display options never changes palette colors/settings,
 * URL, undo, or history.
 */
export function PreferencesDialog({
  preferences,
  onSave,
  onCreatePalette,
  onClose,
}: PreferencesDialogProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const descriptionId = `${baseId}-description`
  const generationHeadingId = `${baseId}-generation`
  const displayHeadingId = `${baseId}-display`
  const countId = `${baseId}-count`
  const countHintId = `${baseId}-count-hint`
  const harmonyId = `${baseId}-harmony`
  const moodId = `${baseId}-mood`
  const showNamesId = `${baseId}-show-color-names`
  const showNamesHintId = `${baseId}-show-color-names-hint`
  const roundedId = `${baseId}-rounded-swatches`
  const roundedHintId = `${baseId}-rounded-swatches-hint`
  const infoId = `${baseId}-color-names-info`
  const dialogRef = useRef<HTMLDialogElement>(null)
  const infoButtonRef = useRef<HTMLButtonElement>(null)
  const infoBubbleRef = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState<Preferences>(() => normalizePreferences(preferences))
  const [infoOpen, setInfoOpen] = useState(false)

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

  // The color-name info callout closes when clicking anywhere outside it.
  useEffect(() => {
    if (!infoOpen) return
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (
        infoButtonRef.current?.contains(target) ||
        infoBubbleRef.current?.contains(target)
      ) {
        return
      }
      setInfoOpen(false)
    }
    window.addEventListener('pointerdown', handlePointerDown, true)
    return () => window.removeEventListener('pointerdown', handlePointerDown, true)
  }, [infoOpen])

  const closeDialog = useCallback(() => {
    const dialog = dialogRef.current
    if (dialog && typeof dialog.close === 'function' && dialog.open) {
      dialog.close()
    }
    onClose()
  }, [onClose])

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault()
    if (infoOpen) {
      setInfoOpen(false)
      return
    }
    closeDialog()
  }

  const handleBackdropClick = (event: ReactMouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) closeDialog()
  }

  const setColorCount = (value: number) => {
    setDraft((current) => ({ ...current, colorCount: clampCount(value) }))
  }

  const handleSave = () => {
    onSave(normalizePreferences(draft))
    closeDialog()
  }

  const handleCreate = () => {
    const normalized = normalizePreferences(draft)
    if (onCreatePalette(normalized)) closeDialog()
  }

  const selectedHarmony =
    HARMONY_OPTIONS.find((option) => option.id === draft.harmony) ?? HARMONY_OPTIONS[0]
  const selectedMood =
    MOOD_OPTIONS.find((option) => option.id === draft.mood) ?? MOOD_OPTIONS[0]
  const isDefault = preferencesEqual(draft, DEFAULT_PREFERENCES)
  const listLabel = COLOR_NAME_LIST_VARIANT === 'full' ? 'full' : 'best-of'
  const countLabel = COLOR_NAME_COUNT.toLocaleString('en-US')

  return (
    <dialog
      ref={dialogRef}
      className="preferences-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={handleCancel}
      onClick={handleBackdropClick}
    >
      <div className="preferences-dialog__panel">
        <header className="preferences-dialog__header">
          <div className="preferences-dialog__heading">
            <h2 id={titleId} className="preferences-dialog__title">
              Preferences
            </h2>
            <p id={descriptionId} className="preferences-dialog__subtitle">
              Defaults for new palettes and how swatches are displayed. Your palette
              colors stay untouched.
            </p>
          </div>
          <button
            type="button"
            className="preferences-dialog__close"
            onClick={closeDialog}
            aria-label="Close preferences"
            title="Close"
          >
            <X size={18} strokeWidth={2.3} aria-hidden="true" />
          </button>
        </header>

        <div className="preferences-dialog__body">
          <section className="preferences-section" aria-labelledby={displayHeadingId}>
            <h3 id={displayHeadingId} className="preferences-section__title">
              Display
            </h3>

            <div className="preferences-toggle-row">
              <div className="preferences-toggle-copy">
                <div className="preferences-toggle-label-line">
                  <label htmlFor={showNamesId} className="preferences-field__label">
                    Show color names
                  </label>
                  <button
                    ref={infoButtonRef}
                    type="button"
                    className="preferences-info-button"
                    aria-label="About color names"
                    aria-expanded={infoOpen}
                    aria-controls={infoId}
                    title="About color names"
                    onClick={() => setInfoOpen((open) => !open)}
                  >
                    <Info size={14} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </div>
                <p id={showNamesHintId} className="preferences-field__hint">
                  Show each color’s name above its hex value.
                </p>
              </div>
              <input
                id={showNamesId}
                type="checkbox"
                role="switch"
                className="preferences-switch"
                checked={draft.showColorNames}
                aria-describedby={showNamesHintId}
                onChange={(event) => {
                  const checked = event.currentTarget.checked
                  setDraft((current) => ({
                    ...current,
                    showColorNames: checked,
                  }))
                }}
              />
            </div>

            {infoOpen && (
              <div
                ref={infoBubbleRef}
                id={infoId}
                className="preferences-info-bubble"
                role="note"
              >
                <p>
                  Color names come from the locally bundled{' '}
                  <strong>color-name-list</strong>. Exact hex matches win; otherwise
                  the nearest named color (by RGB distance) is shown. This build uses
                  the {listLabel} list ({countLabel} names).
                </p>
                <p className="preferences-info-bubble__links">
                  <a
                    href={COLOR_NAME_LIST_FULL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Browse the full color-name list
                  </a>
                  <span aria-hidden="true"> · </span>
                  <a
                    href={COLOR_NAMES_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Source repository
                  </a>
                </p>
              </div>
            )}

            <div className="preferences-toggle-row">
              <div className="preferences-toggle-copy">
                <label htmlFor={roundedId} className="preferences-field__label">
                  Rounded swatches with spacing
                </label>
                <p id={roundedHintId} className="preferences-field__hint">
                  Rounded cards with gaps between colors. Turn off for simple
                  edge-to-edge bars.
                </p>
              </div>
              <input
                id={roundedId}
                type="checkbox"
                role="switch"
                className="preferences-switch"
                checked={draft.roundedSwatches}
                aria-describedby={roundedHintId}
                onChange={(event) => {
                  const checked = event.currentTarget.checked
                  setDraft((current) => ({
                    ...current,
                    roundedSwatches: checked,
                  }))
                }}
              />
            </div>
          </section>

          <section className="preferences-section" aria-labelledby={generationHeadingId}>
            <h3 id={generationHeadingId} className="preferences-section__title">
              Generation defaults
            </h3>
            <div className="preferences-field">
              <label htmlFor={countId} className="preferences-field__label">
                Default color count
              </label>
              <p id={countHintId} className="preferences-field__hint">
                Starting number of swatches for a fresh palette (2–16).
              </p>
              <div className="preferences-count">
                <button
                  type="button"
                  className="preferences-count__button"
                  onClick={() => setColorCount(draft.colorCount - 1)}
                  disabled={draft.colorCount <= PALETTE_LIMITS.min}
                  aria-label="Decrease default color count"
                >
                  <Minus size={15} strokeWidth={2.4} aria-hidden="true" />
                </button>
                <input
                  id={countId}
                  className="preferences-count__slider"
                  type="range"
                  min={PALETTE_LIMITS.min}
                  max={PALETTE_LIMITS.max}
                  step={1}
                  value={draft.colorCount}
                  onChange={(event) => setColorCount(Number(event.currentTarget.value))}
                  aria-valuetext={`${draft.colorCount} colors`}
                  aria-describedby={countHintId}
                />
                <output htmlFor={countId} className="preferences-count__value">
                  {draft.colorCount}
                </output>
                <button
                  type="button"
                  className="preferences-count__button"
                  onClick={() => setColorCount(draft.colorCount + 1)}
                  disabled={draft.colorCount >= PALETTE_LIMITS.max}
                  aria-label="Increase default color count"
                >
                  <Plus size={15} strokeWidth={2.4} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="preferences-dialog__grid">
              <div className="preferences-field">
                <label htmlFor={harmonyId} className="preferences-field__label">
                  Default harmony
                </label>
                <div className="preferences-select-wrap">
                  <select
                    id={harmonyId}
                    className="preferences-select"
                    value={draft.harmony}
                    onChange={(event) => {
                      const harmony = event.currentTarget.value as HarmonyMode
                      setDraft((current) => ({ ...current, harmony }))
                    }}
                  >
                    {HARMONY_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} strokeWidth={2.3} aria-hidden="true" />
                </div>
                <p className="preferences-field__hint">{selectedHarmony.description}</p>
              </div>

              <div className="preferences-field">
                <label htmlFor={moodId} className="preferences-field__label">
                  Default mood
                </label>
                <div className="preferences-select-wrap">
                  <select
                    id={moodId}
                    className="preferences-select"
                    value={draft.mood}
                    onChange={(event) => {
                      const mood = event.currentTarget.value as MoodMode
                      setDraft((current) => ({ ...current, mood }))
                    }}
                  >
                    {MOOD_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} strokeWidth={2.3} aria-hidden="true" />
                </div>
                <p className="preferences-field__hint">{selectedMood.description}</p>
              </div>
            </div>

            <p className="preferences-summary" aria-live="polite">
              New palettes start with <strong>{draft.colorCount} colors</strong> ·{' '}
              <strong>{selectedHarmony.label}</strong> · <strong>{selectedMood.label}</strong>
            </p>
          </section>

          <p className="preferences-note">
            Existing palettes and shared links keep their own colors and generation
            settings. Display preferences apply locally to all palettes; New palette
            from defaults starts fresh, resets locks, and can be undone.
          </p>
          <a
            className="preferences-source-link"
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <GitHubMark size={15} />
            <span>Source code on GitHub</span>
          </a>
        </div>

        <footer className="preferences-dialog__footer">
          <button
            type="button"
            className="preferences-button preferences-button--ghost preferences-dialog__reset"
            onClick={() => setDraft({ ...DEFAULT_PREFERENCES })}
            disabled={isDefault}
          >
            <RotateCcw size={13} strokeWidth={2.3} aria-hidden="true" />
            <span>Reset defaults</span>
          </button>
          <div className="preferences-dialog__actions">
            <button
              type="button"
              className="preferences-button preferences-button--ghost"
              onClick={closeDialog}
            >
              Cancel
            </button>
            <button
              type="button"
              className="preferences-button preferences-button--ghost"
              onClick={handleSave}
            >
              Save
            </button>
            <button
              type="button"
              className="preferences-button preferences-button--primary"
              onClick={handleCreate}
            >
              New palette from defaults
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
