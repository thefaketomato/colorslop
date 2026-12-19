import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, SyntheticEvent } from 'react'
import { ChevronDown, Minus, Plus, RotateCcw, X } from 'lucide-react'
import { PALETTE_LIMITS } from '../config'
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
  type GenerationPreferences,
} from '../lib/preferences'

interface PreferencesDialogProps {
  preferences: GenerationPreferences
  onSave: (preferences: GenerationPreferences) => void
  /** Returns true when the new palette was created and the dialog can close. */
  onCreatePalette: (preferences: GenerationPreferences) => boolean
  onClose: () => void
}

function clampCount(value: number): number {
  return Math.min(PALETTE_LIMITS.max, Math.max(PALETTE_LIMITS.min, Math.round(value)))
}

/**
 * Modal editor for generation defaults. Changes live in draft state until
 * Save/New palette, so Cancel/Esc/backdrop never persist anything.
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
  const countId = `${baseId}-count`
  const countHintId = `${baseId}-count-hint`
  const harmonyId = `${baseId}-harmony`
  const moodId = `${baseId}-mood`
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState<GenerationPreferences>(() =>
    normalizePreferences(preferences),
  )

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
              Generation preferences
            </h2>
            <p id={descriptionId} className="preferences-dialog__subtitle">
              Defaults for new palettes — your current palette stays untouched.
            </p>
          </div>
          <button
            type="button"
            className="preferences-dialog__close"
            onClick={closeDialog}
            aria-label="Close generation preferences"
            title="Close"
          >
            <X size={18} strokeWidth={2.3} aria-hidden="true" />
          </button>
        </header>

        <div className="preferences-dialog__body">
          <section className="preferences-field">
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
          </section>

          <div className="preferences-dialog__grid">
            <section className="preferences-field">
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
            </section>

            <section className="preferences-field">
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
            </section>
          </div>

          <p className="preferences-summary" aria-live="polite">
            New palettes start with <strong>{draft.colorCount} colors</strong> ·{' '}
            <strong>{selectedHarmony.label}</strong> · <strong>{selectedMood.label}</strong>
          </p>
          <p className="preferences-note">
            Existing palettes and shared links keep their own colors and settings. New
            palette from defaults starts fresh, resets locks, and can be undone.
          </p>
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
              Save defaults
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
