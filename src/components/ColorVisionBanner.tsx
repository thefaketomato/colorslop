import { Eye, X } from 'lucide-react'
import {
  COLOR_VISION_APPROXIMATION_NOTE,
  colorVisionLabel,
  type ColorVisionMode,
} from '../lib/colorVision'

interface ColorVisionBannerProps {
  mode: Exclude<ColorVisionMode, 'off'>
  onExit: () => void
}

export function ColorVisionBanner({ mode, onExit }: ColorVisionBannerProps) {
  return (
    <div
      className="vision-banner"
      role="region"
      aria-label="Color vision simulation active"
    >
      <span className="vision-banner__icon" aria-hidden="true">
        <Eye size={17} strokeWidth={2.1} />
      </span>
      <div className="vision-banner__copy" aria-live="polite" aria-atomic="true">
        <p className="vision-banner__title">
          {`Simulating ${colorVisionLabel(mode).toLowerCase()} — hex codes remain original`}
        </p>
        <p className="vision-banner__note">{COLOR_VISION_APPROXIMATION_NOTE}</p>
      </div>
      <button
        type="button"
        className="vision-banner__exit"
        onClick={onExit}
        aria-label="Exit color vision simulation"
      >
        <X size={14} strokeWidth={2.4} aria-hidden="true" />
        <span>Exit</span>
      </button>
    </div>
  )
}
