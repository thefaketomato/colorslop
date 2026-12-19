import { describe, expect, it } from 'vitest'
import {
  MAX_IMAGE_FILE_BYTES,
  filesFromClipboard,
  hasFileDrag,
  isImageLikeFile,
  isSupportedImageType,
  pickImageFile,
  validateImageFile,
} from './imageFiles'

function makeFile(name: string, type: string, size?: number): File {
  const file = new File(['x'], name, { type })
  if (size !== undefined) {
    Object.defineProperty(file, 'size', { configurable: true, value: size })
  }
  return file
}

describe('image file validation', () => {
  it('accepts the supported raster MIME types', () => {
    for (const [name, type] of [
      ['photo.png', 'image/png'],
      ['photo.jpg', 'image/jpeg'],
      ['photo.webp', 'image/webp'],
      ['photo.gif', 'image/gif'],
      ['PHOTO.PNG', 'IMAGE/PNG'],
    ]) {
      expect(isSupportedImageType({ name, type })).toBe(true)
      expect(validateImageFile({ name, type, size: 1024 })).toBeNull()
    }
  })

  it('falls back to image extensions when the MIME type is generic or missing', () => {
    for (const name of ['a.png', 'a.JPG', 'a.jpeg', 'a.webp', 'a.gif']) {
      expect(isSupportedImageType({ name, type: '' })).toBe(true)
      expect(isSupportedImageType({ name, type: 'application/octet-stream' })).toBe(true)
    }
    expect(isSupportedImageType({ name: 'a.png', type: 'text/plain' })).toBe(false)
  })

  it('rejects unsupported file types and images over the size cap', () => {
    expect(validateImageFile({ name: 'notes.txt', type: 'text/plain', size: 10 })).toEqual({
      code: 'unsupported-type',
      message: 'Unsupported file. Choose a PNG, JPEG, WebP, or GIF image.',
    })
    expect(validateImageFile({ name: 'vector.svg', type: 'image/svg+xml', size: 10 })).toMatchObject({
      code: 'unsupported-type',
    })
    expect(validateImageFile({ name: 'photo.png', type: 'image/png', size: MAX_IMAGE_FILE_BYTES })).toBeNull()
    expect(
      validateImageFile({ name: 'photo.png', type: 'image/png', size: MAX_IMAGE_FILE_BYTES + 1 }),
    ).toMatchObject({ code: 'too-large' })
  })

  it('recognizes image-like files including unsupported image types', () => {
    expect(isImageLikeFile({ name: 'a.bmp', type: 'image/bmp' })).toBe(true)
    expect(isImageLikeFile({ name: 'a.png', type: '' })).toBe(true)
    expect(isImageLikeFile({ name: 'a.txt', type: 'text/plain' })).toBe(false)
  })
})

describe('pickImageFile', () => {
  const png = makeFile('photo.png', 'image/png')
  const txt = makeFile('notes.txt', 'text/plain')
  const hugePng = makeFile('huge.png', 'image/png', MAX_IMAGE_FILE_BYTES + 1)
  const svg = makeFile('vector.svg', 'image/svg+xml')

  it('returns null when no image-like files are present', () => {
    expect(pickImageFile([])).toBeNull()
    expect(pickImageFile(null)).toBeNull()
    expect(pickImageFile([txt])).toBeNull()
  })

  it('prefers a valid supported image over other files', () => {
    expect(pickImageFile([txt, hugePng, png])).toBe(png)
  })

  it('falls back to an image-like file so the dialog can explain the problem', () => {
    expect(pickImageFile([txt, hugePng])).toBe(hugePng)
    expect(pickImageFile([txt, svg])).toBe(svg)
  })
})

describe('clipboard and drag helpers', () => {
  const png = makeFile('pasted.png', 'image/png')
  const txt = makeFile('pasted.txt', 'text/plain')

  it('extracts image files from clipboard items and ignores text items', () => {
    const clipboard = {
      items: [
        { kind: 'string', type: 'text/plain', getAsFile: () => null },
        { kind: 'file', type: 'text/plain', getAsFile: () => txt },
        { kind: 'file', type: 'image/png', getAsFile: () => png },
      ],
    }
    expect(filesFromClipboard(clipboard)).toEqual([png])
  })

  it('falls back to clipboard.files when items yield nothing', () => {
    expect(filesFromClipboard({ items: [], files: [txt, png] })).toEqual([png])
    expect(filesFromClipboard({ items: null, files: [png] })).toEqual([png])
  })

  it('returns an empty list for text-only, empty, or missing clipboard data', () => {
    expect(filesFromClipboard({ items: [{ kind: 'string', type: 'text/plain' }], files: [txt] })).toEqual([])
    expect(filesFromClipboard({})).toEqual([])
    expect(filesFromClipboard(null)).toEqual([])
  })

  it('detects drags that carry files', () => {
    expect(hasFileDrag({ types: ['Files'] })).toBe(true)
    expect(hasFileDrag({ types: ['text/plain', 'Files'] })).toBe(true)
    expect(hasFileDrag({ types: ['text/plain'] })).toBe(false)
    expect(hasFileDrag({ types: [] })).toBe(false)
    expect(hasFileDrag(null)).toBe(false)
  })
})
