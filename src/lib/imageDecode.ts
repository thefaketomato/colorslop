import { MAX_DECODE_EDGE, validateImageFile } from './imageFiles'
import type { ImageFileErrorCode } from './imageFiles'

export type ImageDecodeErrorCode = ImageFileErrorCode | 'decode-failed'

export const IMAGE_DECODE_ERROR_MESSAGE =
  "Couldn't read that image. Try another PNG, JPEG, WebP, or GIF file."

export class ImageDecodeError extends Error {
  readonly code: ImageDecodeErrorCode

  constructor(code: ImageDecodeErrorCode, message: string) {
    super(message)
    this.name = 'ImageDecodeError'
    this.code = code
  }
}

export interface DecodedImage {
  width: number
  height: number
  /** RGBA bytes of the downscaled image, ready for color extraction. */
  pixels: Uint8ClampedArray
  originalWidth: number
  originalHeight: number
}

interface LoadedSource {
  source: CanvasImageSource
  width: number
  height: number
  cleanup: () => void
}

async function loadWithImageElement(file: File): Promise<LoadedSource> {
  if (typeof Image === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('Image decoding is unavailable')
  }

  const objectUrl = URL.createObjectURL(file)
  return new Promise<LoadedSource>((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      resolve({
        source: image,
        width: image.naturalWidth || image.width,
        height: image.naturalHeight || image.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      })
    }
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Image element failed to load'))
    }
    image.src = objectUrl
  })
}

async function loadImageSource(file: File): Promise<LoadedSource> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      }
    } catch {
      // Fall through to the <img> decoder for formats or environments where
      // createImageBitmap is unavailable or stricter.
    }
  }
  return loadWithImageElement(file)
}

/**
 * Decodes an image file locally and returns RGBA pixels from a copy whose
 * longest edge is at most `maxEdge` (512px by default).
 *
 * Throws `ImageDecodeError` with a user-presentable message for unsupported,
 * oversized, or unreadable files. No network access is involved.
 */
export async function decodeImageFile(
  file: File,
  maxEdge = MAX_DECODE_EDGE,
): Promise<DecodedImage> {
  const issue = validateImageFile(file)
  if (issue) {
    throw new ImageDecodeError(issue.code, issue.message)
  }

  let loaded: LoadedSource
  try {
    loaded = await loadImageSource(file)
  } catch {
    throw new ImageDecodeError('decode-failed', IMAGE_DECODE_ERROR_MESSAGE)
  }

  try {
    const originalWidth = loaded.width
    const originalHeight = loaded.height
    if (
      !Number.isFinite(originalWidth) ||
      !Number.isFinite(originalHeight) ||
      originalWidth <= 0 ||
      originalHeight <= 0
    ) {
      throw new Error('Image has no dimensions')
    }

    const edgeLimit = Math.max(1, Math.floor(maxEdge))
    const scale = Math.min(1, edgeLimit / Math.max(originalWidth, originalHeight))
    const width = Math.max(1, Math.round(originalWidth * scale))
    const height = Math.max(1, Math.round(originalHeight * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Canvas 2D context is unavailable')

    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(loaded.source, 0, 0, width, height)
    const imageData = context.getImageData(0, 0, width, height)

    return {
      width,
      height,
      pixels: imageData.data,
      originalWidth,
      originalHeight,
    }
  } catch (error) {
    if (error instanceof ImageDecodeError) throw error
    throw new ImageDecodeError('decode-failed', IMAGE_DECODE_ERROR_MESSAGE)
  } finally {
    loaded.cleanup()
  }
}
