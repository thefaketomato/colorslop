import { describe, expect, it } from 'vitest'
import { ImageDecodeError, decodeImageFile } from './imageDecode'
import { MAX_IMAGE_FILE_BYTES } from './imageFiles'

describe('decodeImageFile validation', () => {
  it('rejects unsupported file types with a typed, user-facing error', async () => {
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    await expect(decodeImageFile(file)).rejects.toMatchObject({
      name: 'ImageDecodeError',
      code: 'unsupported-type',
      message: 'Unsupported file. Choose a PNG, JPEG, WebP, or GIF image.',
    })
  })

  it('rejects images above the size cap', async () => {
    const file = new File(['x'], 'huge.png', { type: 'image/png' })
    Object.defineProperty(file, 'size', { configurable: true, value: MAX_IMAGE_FILE_BYTES + 1 })
    await expect(decodeImageFile(file)).rejects.toMatchObject({
      code: 'too-large',
    })
  })

  it('wraps decoder failures as decode-failed errors', async () => {
    const file = new File(['not really an image'], 'broken.png', { type: 'image/png' })
    let caught: unknown
    try {
      await decodeImageFile(file)
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(ImageDecodeError)
    expect((caught as ImageDecodeError).code).toBe('decode-failed')
    expect((caught as ImageDecodeError).message).toContain("Couldn't read that image")
  })
})
