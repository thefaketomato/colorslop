import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadBlobFile, downloadTextFile, readFileText } from './download'

interface ClickedLink {
  download: string
  href: string
}

let clicks: ClickedLink[] = []
let blobs: Blob[] = []
let originalCreateObjectURL: PropertyDescriptor | undefined
let originalRevokeObjectURL: PropertyDescriptor | undefined

beforeEach(() => {
  clicks = []
  blobs = []
  originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
  originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn((blob: Blob) => {
      blobs.push(blob)
      return `blob:test-${blobs.length}`
    }),
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push({ download: this.download, href: this.href })
  })
})

afterEach(() => {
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

describe('download helpers', () => {
  it('downloads text via an object URL, uses the requested MIME type, and revokes the URL', () => {
    downloadTextFile('palette.css', ':root { --palette-1: #FF0000; }', 'text/css')
    expect(blobs).toHaveLength(1)
    expect(blobs[0].type).toBe('text/css')
    expect(clicks).toEqual([
      { download: 'palette.css', href: 'blob:test-1' },
    ])
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-1')
    expect(document.querySelector('a[download="palette.css"]')).toBeNull()
  })

  it('downloads a Blob directly and throws when blob URLs are unavailable', () => {
    const blob = new Blob(['abc'], { type: 'image/png' })
    downloadBlobFile('card.png', blob)
    expect(blobs).toEqual([blob])
    expect(clicks[0]).toEqual({ download: 'card.png', href: 'blob:test-1' })

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: undefined,
    })
    expect(() => downloadBlobFile('card.png', blob)).toThrow('Blob downloads are unavailable')
  })

  it('falls back to a data URL for text when object URLs are unavailable', () => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: undefined,
    })
    downloadTextFile('palette.json', '{"ok":true}', 'application/json')
    expect(clicks).toHaveLength(1)
    expect(clicks[0].download).toBe('palette.json')
    expect(clicks[0].href).toBe(
      `data:application/json;charset=utf-8,${encodeURIComponent('{"ok":true}')}`,
    )
  })

  it('reads file text through Blob.text or the FileReader fallback', async () => {
    const modern = new File(['{"version":1}'], 'palette.json', {
      type: 'application/json',
    })
    expect(await readFileText(modern)).toBe('{"version":1}')

    // Objects without text() exercise the FileReader implementation.
    const fallbackBlob = new File(['fallback text'], 'note.txt', { type: 'text/plain' })
    Object.defineProperty(fallbackBlob, 'text', { value: undefined })
    expect(await readFileText(fallbackBlob)).toBe('fallback text')
  })
})
