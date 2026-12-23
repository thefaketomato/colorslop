import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderPaletteCardPng } from './paletteCardPng'

let failImage = false
let originalCreateObjectURL: PropertyDescriptor | undefined
let originalRevokeObjectURL: PropertyDescriptor | undefined

class MockImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  set src(_value: string) {
    queueMicrotask(() => {
      if (failImage) this.onerror?.()
      else this.onload?.()
    })
  }
}

beforeEach(() => {
  failImage = false
  originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
  originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => 'blob:card-svg'),
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  })
  vi.stubGlobal('Image', MockImage)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  if (originalCreateObjectURL) {
    Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL)
  } else {
    Reflect.deleteProperty(URL, 'createObjectURL')
  }
  if (originalRevokeObjectURL) {
    Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL)
  } else {
    Reflect.deleteProperty(URL, 'revokeObjectURL')
  }
})

describe('renderPaletteCardPng', () => {
  it('rasterizes the SVG at card dimensions and resolves a PNG Blob', async () => {
    const drawImage = vi.fn()
    const pngBlob = new Blob(['png'], { type: 'image/png' })
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ drawImage })),
      toBlob: vi.fn((callback: BlobCallback, type?: string) => {
        expect(type).toBe('image/png')
        callback(pngBlob)
      }),
    }
    const originalCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName === 'canvas') return canvas as unknown as HTMLCanvasElement
      return originalCreateElement(tagName)
    }) as typeof document.createElement)

    const result = await renderPaletteCardPng('<svg xmlns="http://www.w3.org/2000/svg"/>')
    expect(result).toBe(pngBlob)
    expect(canvas.width).toBe(1600)
    expect(canvas.height).toBe(1000)
    expect(drawImage).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:card-svg')
  })

  it('rejects when the SVG image fails to load or encoding fails', async () => {
    failImage = true
    await expect(renderPaletteCardPng('<svg/>')).rejects.toThrow(
      'Could not render the palette card SVG',
    )
    failImage = false

    const originalCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ drawImage: vi.fn() }),
          toBlob: (callback: BlobCallback) => callback(null),
        } as unknown as HTMLCanvasElement
      }
      return originalCreateElement(tagName)
    }) as typeof document.createElement)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const rejection = renderPaletteCardPng('<svg/>')
    // Unhandled rejection from image.onload is converted into a promise rejection.
    await expect(rejection).rejects.toThrow('PNG encoding failed')
  })
})
