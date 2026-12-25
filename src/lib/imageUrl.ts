import {
  MAX_IMAGE_FILE_BYTES,
  isSupportedImageType,
  validateImageFile,
} from './imageFiles'

export const IMAGE_URL_TIMEOUT_MS = 30_000
export const IMAGE_URL_NETWORK_MESSAGE =
  "Couldn't load that image from its URL. The site may block cross-origin downloads — download it and choose it as a file instead."
export const IMAGE_URL_TIMEOUT_MESSAGE =
  'Timed out loading that image. Try again or use a local file instead.'
export const IMAGE_URL_TYPE_MESSAGE = "That link isn't a PNG, JPEG, WebP, or GIF image."

const MAX_MEGABYTES = Math.round(MAX_IMAGE_FILE_BYTES / (1024 * 1024))
const TOO_LARGE_MESSAGE = `That image is too large. Choose an image under ${MAX_MEGABYTES} MB.`

export type ImageUrlIssueCode = 'empty' | 'invalid-url' | 'unsupported-protocol'

export type ImageUrlErrorCode =
  | ImageUrlIssueCode
  | 'aborted'
  | 'timeout'
  | 'network'
  | 'http-status'
  | 'unsupported-type'
  | 'too-large'

export interface ImageUrlIssue {
  code: ImageUrlIssueCode
  message: string
}

export class ImageUrlError extends Error {
  readonly code: ImageUrlErrorCode

  constructor(code: ImageUrlErrorCode, message: string) {
    super(message)
    this.name = 'ImageUrlError'
    this.code = code
  }
}

/** Validates a user-entered image URL. Only explicit http(s) URLs are allowed. */
export function validateImageUrl(raw: string): ImageUrlIssue | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { code: 'empty', message: 'Enter the URL of an image.' }
  }

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return { code: 'invalid-url', message: 'Enter a full image URL starting with https://.' }
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { code: 'unsupported-protocol', message: 'Use an http:// or https:// image URL.' }
  }

  return null
}

/** Derives a display file name from the URL path, falling back to a generic label. */
export function filenameFromImageUrl(url: URL): string {
  if (url.pathname.endsWith('/')) return 'Remote image'
  const segments = url.pathname.split('/').filter(Boolean)
  const last = segments[segments.length - 1] ?? ''
  let decoded = last
  try {
    decoded = decodeURIComponent(last)
  } catch {
    // Keep the raw path segment when it contains malformed percent escapes.
  }
  const cleaned = decoded.trim().slice(0, 120)
  return cleaned || 'Remote image'
}

function normalizeContentType(value: string | null): string {
  if (!value) return ''
  const [type] = value.split(';', 1)
  return type.trim().toLowerCase()
}

function tooLargeError(): ImageUrlError {
  return new ImageUrlError('too-large', TOO_LARGE_MESSAGE)
}

async function readImageBlob(
  response: Response,
  contentType: string,
  maxBytes: number,
): Promise<Blob> {
  const body = response.body
  if (!body || typeof body.getReader !== 'function') {
    const blob = await response.blob()
    if (blob.size > maxBytes) throw tooLargeError()
    return blob
  }

  const reader = body.getReader()
  const chunks: BlobPart[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value || value.byteLength === 0) continue
    total += value.byteLength
    if (total > maxBytes) {
      try {
        await reader.cancel()
      } catch {
        // The limit error is what matters; a failed cancel is harmless.
      }
      throw tooLargeError()
    }
    chunks.push(value as BlobPart)
  }

  return new Blob(chunks, { type: contentType })
}

export type ImageUrlFetch = (input: string, init?: RequestInit) => Promise<Response>

export interface FetchImageFromUrlOptions {
  signal?: AbortSignal
  timeoutMs?: number
  fetchImpl?: ImageUrlFetch
  maxBytes?: number
}

export interface FetchedImage {
  file: File
  sourceUrl: string
  filename: string
}

/**
 * Downloads an image directly from its host in the browser and wraps it as a
 * File for the existing local decode pipeline. The host must allow CORS; no
 * proxy is involved and cookies/credentials are never sent.
 */
export async function fetchImageFromUrl(
  rawUrl: string,
  options: FetchImageFromUrlOptions = {},
): Promise<FetchedImage> {
  const issue = validateImageUrl(rawUrl)
  if (issue) throw new ImageUrlError(issue.code, issue.message)

  const url = new URL(rawUrl.trim())
  const filename = filenameFromImageUrl(url)
  const {
    signal,
    timeoutMs = IMAGE_URL_TIMEOUT_MS,
    fetchImpl = fetch,
    maxBytes = MAX_IMAGE_FILE_BYTES,
  } = options

  if (signal?.aborted) {
    throw new ImageUrlError('aborted', 'The image request was canceled.')
  }

  const controller = new AbortController()
  let timedOut = false
  const handleAbort = () => controller.abort()
  signal?.addEventListener('abort', handleAbort, { once: true })
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, Math.max(0, timeoutMs))

  const cancelledError = () =>
    signal?.aborted
      ? new ImageUrlError('aborted', 'The image request was canceled.')
      : timedOut
        ? new ImageUrlError('timeout', IMAGE_URL_TIMEOUT_MESSAGE)
        : null

  try {
    let response: Response
    try {
      response = await fetchImpl(url.href, {
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      })
    } catch {
      throw (
        cancelledError() ?? new ImageUrlError('network', IMAGE_URL_NETWORK_MESSAGE)
      )
    }

    if (!response.ok) {
      throw new ImageUrlError(
        'http-status',
        `Couldn't load that image (HTTP ${response.status}). Check that the link points directly to an image.`,
      )
    }

    const contentType = normalizeContentType(response.headers.get('content-type'))
    if (!isSupportedImageType({ name: filename, type: contentType })) {
      throw new ImageUrlError('unsupported-type', IMAGE_URL_TYPE_MESSAGE)
    }

    const lengthHeader = response.headers.get('content-length')
    if (lengthHeader) {
      const declared = Number(lengthHeader)
      if (Number.isFinite(declared) && declared > maxBytes) throw tooLargeError()
    }

    let blob: Blob
    try {
      blob = await readImageBlob(response, contentType, maxBytes)
    } catch (error) {
      if (error instanceof ImageUrlError) throw error
      throw cancelledError() ?? new ImageUrlError('network', IMAGE_URL_NETWORK_MESSAGE)
    }

    if (blob.size > maxBytes) throw tooLargeError()

    const file = new File([blob], filename, {
      type: contentType || blob.type || '',
    })
    const fileIssue = validateImageFile(file)
    if (fileIssue) {
      throw new ImageUrlError(
        fileIssue.code === 'too-large' ? 'too-large' : 'unsupported-type',
        fileIssue.message,
      )
    }

    return { file, sourceUrl: url.href, filename }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', handleAbort)
  }
}
