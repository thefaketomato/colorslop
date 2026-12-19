import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent, SyntheticEvent } from 'react'
import { Check, Copy, X } from 'lucide-react'
import { useTransientFlag } from '../hooks/useTransientFlag'
import { copyText } from '../lib/clipboard'
import { readableInk } from '../lib/color'
import type { Swatch } from '../lib/paletteState'
import {
  RAMP_STEPS,
  buildRamp,
  formatRampText,
  type RampColor,
  type RampStep,
} from '../lib/ramps'

interface ShadeRampDialogProps {
  swatch: Swatch
  index: number
  total: number
  onApply: (hex: string, step: RampStep) => void
  onClose: () => void
}

type RampStyle = CSSProperties & {
  '--ramp-color': string
  '--ramp-ink': string
}

interface RampStepCardProps {
  entry: RampColor
  colorNumber: number
  isCurrent: boolean
  onCopy: (entry: RampColor) => Promise<boolean>
  onApply: (hex: string, step: RampStep) => void
}

function RampStepCard({
  entry,
  colorNumber,
  isCurrent,
  onCopy,
  onApply,
}: RampStepCardProps) {
  const [copied, flashCopied] = useTransientFlag(1400)
  const style: RampStyle = {
    '--ramp-color': entry.hex,
    '--ramp-ink': entry.ink,
  }

  const handleCopy = async () => {
    const ok = await onCopy(entry)
    if (ok) flashCopied()
  }

  return (
    <li className="ramp-step" style={style}>
      <button
        type="button"
        className={`ramp-step__copy${copied ? ' is-copied' : ''}`}
        onClick={handleCopy}
        aria-label={`Copy step ${entry.step} color ${entry.hex}`}
        title={`Copy ${entry.hex}`}
      >
        <span className="ramp-step__top">
          <span className="ramp-step__step">{entry.step}</span>
          {copied ? (
            <Check size={13} strokeWidth={2.8} aria-hidden="true" />
          ) : (
            <Copy size={12} strokeWidth={2.3} aria-hidden="true" />
          )}
        </span>
        <span className="ramp-step__hex">{entry.hex}</span>
      </button>
      <button
        type="button"
        className="ramp-step__apply"
        onClick={() => onApply(entry.hex, entry.step)}
        disabled={isCurrent}
        aria-label={
          isCurrent
            ? `Current color ${entry.hex} (step ${entry.step})`
            : `Apply ${entry.hex} (step ${entry.step})`
        }
        title={isCurrent ? 'Current color' : `Apply ${entry.hex} to color ${colorNumber}`}
      >
        {isCurrent ? 'Current' : 'Apply'}
      </button>
    </li>
  )
}

/**
 * Modal tonal ramp for one swatch. Views and copies never touch the palette;
 * only an explicit Apply returns a color to the caller.
 */
export function ShadeRampDialog({
  swatch,
  index,
  total,
  onApply,
  onClose,
}: ShadeRampDialogProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const descriptionId = `${baseId}-description`
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [announcement, setAnnouncement] = useState('')
  const [rampCopied, flashRampCopied] = useTransientFlag(1600)

  const ramp = useMemo(() => buildRamp(swatch.hex), [swatch.hex])
  const sourceStyle: RampStyle = {
    '--ramp-color': swatch.hex,
    '--ramp-ink': readableInk(swatch.hex),
  }

  // Open the native modal dialog and keep dropped files from navigating away
  // while window-wide image import is suspended.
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

  const handleDialogCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault()
    closeDialog()
  }

  const handleDialogClick = (event: ReactMouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) closeDialog()
  }

  const handleCopyStep = useCallback(async (entry: RampColor): Promise<boolean> => {
    const ok = await copyText(entry.hex)
    setAnnouncement(
      ok
        ? `Copied ${entry.hex} (step ${entry.step})`
        : `Couldn't copy ${entry.hex}`,
    )
    return ok
  }, [])

  const handleCopyRamp = async () => {
    const ok = await copyText(formatRampText(ramp))
    if (ok) {
      flashRampCopied()
      setAnnouncement(`Copied ${RAMP_STEPS.length}-step ramp`)
    } else {
      setAnnouncement("Couldn't copy ramp")
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="ramp-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={handleDialogCancel}
      onClick={handleDialogClick}
    >
      <div className="ramp-dialog__panel">
        <header className="ramp-dialog__header">
          <div className="ramp-dialog__heading">
            <span
              className="ramp-dialog__source-chip"
              style={sourceStyle}
              aria-hidden="true"
            >
              Aa
            </span>
            <div className="ramp-dialog__heading-text">
              <h2 id={titleId} className="ramp-dialog__title">
                Shade and tint ramp
              </h2>
              <p id={descriptionId} className="ramp-dialog__subtitle">
                Color {index + 1} of {total} · {swatch.hex}
                {swatch.locked ? ' · Locked' : ''} · 50–900 OKLCH scale
              </p>
            </div>
          </div>
          <button
            type="button"
            className="ramp-dialog__close"
            onClick={closeDialog}
            aria-label="Close shade and tint ramp"
            title="Close"
          >
            <X size={18} strokeWidth={2.3} aria-hidden="true" />
          </button>
        </header>

        <div className="ramp-dialog__body">
          <p className="ramp-dialog__note">
            Tints lighten toward 50 and shades darken toward 900 in OKLCH. Copy a
            color or apply it to replace this swatch — applying is undoable
            {swatch.locked ? ' and keeps it locked' : ''}.
          </p>
          <ol className="ramp-grid" aria-label="Shade and tint ramp steps">
            {ramp.map((entry) => (
              <RampStepCard
                key={entry.step}
                entry={entry}
                colorNumber={index + 1}
                isCurrent={entry.hex === swatch.hex}
                onCopy={handleCopyStep}
                onApply={onApply}
              />
            ))}
          </ol>
        </div>

        <footer className="ramp-dialog__footer">
          <span
            className="sr-only"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {announcement}
          </span>
          <button
            type="button"
            className={`ramp-button ramp-button--ghost${rampCopied ? ' is-copied' : ''}`}
            onClick={handleCopyRamp}
          >
            {rampCopied ? (
              <Check size={15} strokeWidth={2.6} aria-hidden="true" />
            ) : (
              <Copy size={14} strokeWidth={2.3} aria-hidden="true" />
            )}
            <span>{rampCopied ? 'Ramp copied' : 'Copy full ramp'}</span>
          </button>
          <button
            type="button"
            className="ramp-button ramp-button--primary"
            onClick={closeDialog}
          >
            Close
          </button>
        </footer>
      </div>
    </dialog>
  )
}
