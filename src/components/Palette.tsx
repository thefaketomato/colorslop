import type { ColorVisionMode } from '../lib/colorVision'
import type { Swatch } from '../lib/paletteState'
import { ColorSwatch } from './ColorSwatch'

interface PaletteProps {
  swatches: Swatch[]
  stacked: boolean
  canRemove: boolean
  visionMode: ColorVisionMode
  onToggleLock: (id: string) => void
  onColorChange: (id: string, hex: string) => void
  onColorPreview: (id: string, hex: string, recordHistory: boolean) => void
  onColorCommit: (id: string, hex: string) => void
  onRemove: (id: string) => void
  onNotify: (message: string) => void
}

export function Palette({
  swatches,
  stacked,
  canRemove,
  visionMode,
  onToggleLock,
  onColorChange,
  onColorPreview,
  onColorCommit,
  onRemove,
  onNotify,
}: PaletteProps) {
  return (
    <main
      className={`palette ${stacked ? 'palette--stacked' : 'palette--columns'}`}
      aria-label="Color palette"
    >
      {swatches.map((swatch, index) => (
        <ColorSwatch
          key={swatch.id}
          swatch={swatch}
          index={index}
          total={swatches.length}
          canRemove={canRemove}
          visionMode={visionMode}
          onToggleLock={onToggleLock}
          onColorChange={onColorChange}
          onColorPreview={onColorPreview}
          onColorCommit={onColorCommit}
          onRemove={onRemove}
          onNotify={onNotify}
        />
      ))}
    </main>
  )
}
