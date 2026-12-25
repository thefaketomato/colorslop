import { describe, expect, it, vi } from 'vitest'
import {
  IMAGE_URL_NETWORK_MESSAGE,
  IMAGE_URL_TIMEOUT_MESSAGE,
  IMAGE_URL_TYPE_MESSAGE,
  ImageUrlError,
  fetchImageFromUrl,
  filenameFromImageUrl,
  validateImageUrl,
} from './imageUrl'

const BYTES = new Uint8Array([1, 2, 3, 4])

interface FakeResponseOptions {
  status?: number
  contentType?: string | null
  contentLength?: string | null
  chunks?: Uint8Array<ArrayBuffer>[]
  useBody?: boolean
  blobBytes?: Uint8Array<ArrayBuffer>
}

function streamFromChunks(chunks: Uint8Array<ArrayBuffer>[]) {
  let index = 0
  let cancelled = false
  return {
    getReader() {
      return {
        async read() {
          if (cancelled || index >= chunks.length) {
            return { done: true, value: undefined }
          }
          const value = chunks[index]
          index += 1
          return { done: false, value }
        },
        async cancel() {
          cancelled = true
        },
      }
    },
  }
}

function fakeResponse(options: FakeResponseOptions = {}): Response {
  const status = options.status ?? 200
  const contentType = options.contentType === undefined ? 'image/png' : options.contentType
  const headers = new Map<string, string>()
  if (contentType !== null) headers.set('content-type', contentType)
  if (options.contentLength) headers.set('content-length', options.contentLength)
  const chunks = options.chunks ?? [options.blobBytes ?? BYTES]
  const blob = new Blob(chunks, { type: contentType ?? '' })
  const response = {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => headers.get(name.toLowerCase()) ?? null,
    },
    body: options.useBody === false ? null : streamFromChunks(chunks),
    blob: async () => blob,
  }
  return response as unknown as Response
}

function fetchReturning(response: Response) {
  return vi.fn(async (_input: string, _init?: RequestInit) => response)
}

describe('validateImageUrl', () => {
  it('accepts http and https URLs and trims whitespace', () => {
    expect(validateImageUrl('  https://example.com/photo.png  ')).toBeNull()
    expect(validateImageUrl('http://localhost:5173/photo.jpg')).toBeNull()
  })

  it('rejects empty, malformed, and non-http(s) URLs with specific issues', () => {
    expect(validateImageUrl('   ')).toMatchObject({ code: 'empty' })
    expect(validateImageUrl('not a url')).toMatchObject({ code: 'invalid-url' })
    expect(validateImageUrl('/relative/photo.png')).toMatchObject({ code: 'invalid-url' })
    expect(validateImageUrl('javascript:alert(1)')).toMatchObject({
      code: 'unsupported-protocol',
    })
    expect(validateImageUrl('file:///tmp/photo.png')).toMatchObject({
      code: 'unsupported-protocol',
    })
    expect(validateImageUrl('data:image/png;base64,AAAA')).toMatchObject({
      code: 'unsupported-protocol',
    })
    expect(validateImageUrl('ftp://example.com/photo.png')).toMatchObject({
      code: 'unsupported-protocol',
    })
  })
})

describe('filenameFromImageUrl', () => {
  it('derives a decoded file name from the URL path', () => {
    expect(
      filenameFromImageUrl(new URL('https://example.com/a/My%20Photo.JPG?size=large#top')),
    ).toBe('My Photo.JPG')
  })

  it('falls back when the path has no usable file name', () => {
    expect(filenameFromImageUrl(new URL('https://example.com/'))).toBe('Remote image')
    expect(filenameFromImageUrl(new URL('https://example.com/images/'))).toBe('Remote image')
    expect(filenameFromImageUrl(new URL('https://example.com/%E0%A4%A.png'))).toBe('%E0%A4%A.png')
  })
})

describe('fetchImageFromUrl', () => {
  it('fetches with CORS/no-credentials/no-referrer settings and returns a File', async () => {
    const fetchImpl = fetchReturning(fakeResponse())
    const result = await fetchImageFromUrl('  https://example.com/photos/beach.png  ', {
      fetchImpl,
    })

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [input, init] = fetchImpl.mock.calls[0]
    expect(input).toBe('https://example.com/photos/beach.png')
    expect(init).toMatchObject({
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    expect(init?.signal).toBeInstanceOf(AbortSignal)

    expect(result.sourceUrl).toBe('https://example.com/photos/beach.png')
    expect(result.filename).toBe('beach.png')
    expect(result.file.name).toBe('beach.png')
    expect(result.file.type).toBe('image/png')
    expect(result.file.size).toBe(BYTES.byteLength)
  })

  it('normalizes parameterized content types and accepts octet-stream with an image extension', async () => {
    const jpeg = await fetchImageFromUrl('https://example.com/photo.jpg', {
      fetchImpl: fetchReturning(fakeResponse({ contentType: 'image/jpeg; charset=binary' })),
    })
    expect(jpeg.file.type).toBe('image/jpeg')

    const octet = await fetchImageFromUrl('https://example.com/photo.webp', {
      fetchImpl: fetchReturning(
        fakeResponse({ contentType: 'application/octet-stream' }),
      ),
    })
    expect(octet.file.name).toBe('photo.webp')
    expect(octet.file.type).toBe('application/octet-stream')
  })

  it('rejects non-image links and HTTP error statuses', async () => {
    await expect(
      fetchImageFromUrl('https://example.com/page', {
        fetchImpl: fetchReturning(fakeResponse({ contentType: 'text/html' })),
      }),
    ).rejects.toMatchObject({ code: 'unsupported-type', message: IMAGE_URL_TYPE_MESSAGE })

    await expect(
      fetchImageFromUrl('https://example.com/missing.png', {
        fetchImpl: fetchReturning(fakeResponse({ status: 404 })),
      }),
    ).rejects.toMatchObject({ code: 'http-status' })
  })

  it('maps fetch failures (including CORS blocks) to a helpful network message', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(
      fetchImageFromUrl('https://example.com/photo.png', { fetchImpl }),
    ).rejects.toMatchObject({ code: 'network', message: IMAGE_URL_NETWORK_MESSAGE })
  })

  it('rejects invalid URLs before calling fetch', async () => {
    const fetchImpl = vi.fn()
    await expect(
      fetchImageFromUrl('ftp://example.com/photo.png', { fetchImpl }),
    ).rejects.toBeInstanceOf(ImageUrlError)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('aborts timed-out requests with a timeout message', async () => {
    const fetchImpl = vi.fn(
      (_input: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )
    await expect(
      fetchImageFromUrl('https://example.com/slow.png', { fetchImpl, timeoutMs: 5 }),
    ).rejects.toMatchObject({ code: 'timeout', message: IMAGE_URL_TIMEOUT_MESSAGE })
  })

  it('propagates caller aborts as aborted errors', async () => {
    const controller = new AbortController()
    const fetchImpl = vi.fn(
      (_input: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )
    const promise = fetchImageFromUrl('https://example.com/photo.png', {
      fetchImpl,
      signal: controller.signal,
      timeoutMs: 1_000,
    })
    controller.abort()
    await expect(promise).rejects.toMatchObject({ code: 'aborted' })
  })

  it('rejects oversized images from Content-Length before reading the body', async () => {
    const fetchImpl = fetchReturning(
      fakeResponse({ contentLength: '999999999', chunks: [BYTES] }),
    )
    await expect(
      fetchImageFromUrl('https://example.com/huge.png', { fetchImpl, maxBytes: 10 }),
    ).rejects.toMatchObject({ code: 'too-large' })
  })

  it('enforces the size limit while streaming when Content-Length is missing', async () => {
    const chunks = [new Uint8Array(4), new Uint8Array(3)]
    const tooBig = fetchReturning(fakeResponse({ chunks }))
    await expect(
      fetchImageFromUrl('https://example.com/big.png', { fetchImpl: tooBig, maxBytes: 5 }),
    ).rejects.toMatchObject({ code: 'too-large' })

    const exact = fetchReturning(fakeResponse({ chunks: [new Uint8Array(5)] }))
    const result = await fetchImageFromUrl('https://example.com/ok.png', {
      fetchImpl: exact,
      maxBytes: 5,
    })
    expect(result.file.size).toBe(5)
  })

  it('falls back to response.blob() when no stream body is available', async () => {
    const fetchImpl = fetchReturning(
      fakeResponse({ useBody: false, blobBytes: new Uint8Array(6) }),
    )
    await expect(
      fetchImageFromUrl('https://example.com/photo.png', { fetchImpl, maxBytes: 5 }),
    ).rejects.toMatchObject({ code: 'too-large' })

    const okFetch = fetchReturning(
      fakeResponse({ useBody: false, blobBytes: new Uint8Array(4) }),
    )
    const result = await fetchImageFromUrl('https://example.com/photo.png', {
      fetchImpl: okFetch,
      maxBytes: 5,
    })
    expect(result.file.size).toBe(4)
  })
})
