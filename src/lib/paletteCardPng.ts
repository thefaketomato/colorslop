import { PALETTE_CARD_HEIGHT, PALETTE_CARD_WIDTH } from './paletteExport'

/**
 * Rasterizes the self-contained palette card SVG to a PNG Blob in the browser.
 * Rejects when canvas/image encoding is unavailable or the SVG fails to load.
 */
export function renderPaletteCardPng(
  svg: string,
  width = PALETTE_CARD_WIDTH,
  height = PALETTE_CARD_HEIGHT,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (
      typeof document === 'undefined' ||
      typeof Image === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      reject(new Error('PNG export is unavailable in this environment'))
      return
    }

    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    const revoke = () => {
      if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url)
    }
    const image = new Image()

    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas 2D context is unavailable')
        context.drawImage(image, 0, 0, width, height)
        revoke()
        if (typeof canvas.toBlob !== 'function') {
          throw new Error('PNG encoding is unavailable')
        }
        canvas.toBlob((blob) => {
          if (blob) resolve(blob)
          else reject(new Error('PNG encoding failed'))
        }, 'image/png')
      } catch (error) {
        revoke()
        reject(error instanceof Error ? error : new Error('PNG encoding failed'))
      }
    }
    image.onerror = () => {
      revoke()
      reject(new Error('Could not render the palette card SVG'))
    }
    image.src = url
  })
}
