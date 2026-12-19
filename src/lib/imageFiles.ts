export const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

export const IMAGE_ACCEPT_ATTR = ACCEPTED_IMAGE_TYPES.join(',')

export const MAX_IMAGE_FILE_BYTES = 25 * 1024 * 1024
export const MAX_DECODE_EDGE = 512

const IMAGE_EXTENSION = /\.(png|jpe?g|webp|gif)$/i
const MAX_MEGABYTES = Math.round(MAX_IMAGE_FILE_BYTES / (1024 * 1024))

export type ImageFileErrorCode = 'unsupported-type' | 'too-large'

export interface ImageFileIssue {
  code: ImageFileErrorCode
  message: string
}

export interface FileLike {
  name: string
  type: string
  size: number
}

export function isSupportedImageType(file: Pick<FileLike, 'name' | 'type'>): boolean {
  const type = file.type.toLowerCase()
  if ((ACCEPTED_IMAGE_TYPES as readonly string[]).includes(type)) return true
  // Some systems report an empty or generic MIME type for dropped files.
  return (type === '' || type === 'application/octet-stream') && IMAGE_EXTENSION.test(file.name)
}

export function isImageLikeFile(file: Pick<FileLike, 'name' | 'type'>): boolean {
  return file.type.toLowerCase().startsWith('image/') || IMAGE_EXTENSION.test(file.name)
}

export function validateImageFile(file: FileLike): ImageFileIssue | null {
  if (!isSupportedImageType(file)) {
    return {
      code: 'unsupported-type',
      message: 'Unsupported file. Choose a PNG, JPEG, WebP, or GIF image.',
    }
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    return {
      code: 'too-large',
      message: `That image is too large. Choose a file under ${MAX_MEGABYTES} MB.`,
    }
  }
  return null
}

/**
 * Picks the best candidate from dropped/pasted files: a valid supported image
 * first, otherwise an image-like file so the dialog can explain what is wrong.
 */
export function pickImageFile(files: ArrayLike<File> | null | undefined): File | null {
  if (!files) return null
  const list = Array.from(files)
  if (list.length === 0) return null
  return (
    list.find((file) => validateImageFile(file) === null) ??
    list.find((file) => isImageLikeFile(file)) ??
    null
  )
}

export interface ClipboardItemLike {
  kind?: string
  type?: string
  getAsFile?: () => File | null
}

export interface ClipboardDataLike {
  items?: ArrayLike<ClipboardItemLike> | null
  files?: ArrayLike<File> | null
}

/** Extracts image files from a paste event's clipboard data. */
export function filesFromClipboard(data: ClipboardDataLike | null | undefined): File[] {
  if (!data) return []

  const files: File[] = []
  if (data.items) {
    for (const item of Array.from(data.items)) {
      if (item.kind !== 'file' || !item.type?.toLowerCase().startsWith('image/')) continue
      const file = item.getAsFile?.()
      if (file) files.push(file)
    }
  }

  if (files.length === 0 && data.files) {
    for (const file of Array.from(data.files)) {
      if (file.type.toLowerCase().startsWith('image/') || isImageLikeFile(file)) {
        files.push(file)
      }
    }
  }

  return files
}

/** True when a drag event carries files (as opposed to text or links). */
export function hasFileDrag(dataTransfer: { types?: ArrayLike<string> } | null | undefined): boolean {
  if (!dataTransfer?.types) return false
  return Array.from(dataTransfer.types).includes('Files')
}
