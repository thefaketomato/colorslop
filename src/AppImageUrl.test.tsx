import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { decodeImageFile } from './lib/imageDecode'
import type { DecodedImage } from './lib/imageDecode'

vi.mock('./lib/imageDecode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lib/imageDecode')>()
  return { ...actual, decodeImageFile: vi.fn() }
})

const mockedDecode = vi.mocked(decodeImageFile)

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF']
const ORANGE = [255, 136, 0] as const
const PURPLE = [136, 0, 255] as const
const CYAN = [0, 255, 255] as const

function pixelsFromColors(
  entries: ReadonlyArray<{ rgb: readonly [number, number, number]; count: number }>,
): DecodedImage {
  const pixels: Array<readonly [number, number, number]> = []
  for (const entry of entries) {
    for (let index = 0; index < entry.count; index += 1) pixels.push(entry.rgb)
  }
  const data = new Uint8ClampedArray(pixels.length * 4)
  pixels.forEach(([r, g, b], index) => {
    data[index * 4] = r
    data[index * 4 + 1] = g
    data[index * 4 + 2] = b
    data[index * 4 + 3] = 255
  })
  return {
    width: pixels.length,
    height: 1,
    pixels: data,
    originalWidth: pixels.length,
    originalHeight: 1,
  }
}

function threeColorImage(): DecodedImage {
  return pixelsFromColors([
    { rgb: ORANGE, count: 5 },
    { rgb: PURPLE, count: 4 },
    { rgb: CYAN, count: 3 },
  ])
}

function imageFile(name = 'photo.png', type = 'image/png'): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type })
}

function setUrlPalette(colors = BASE_PALETTE): void {
  const token = colors.map((hex) => hex.slice(1)).join('-')
  window.history.replaceState(null, '', `/?palette=${token}`)
}

function getHexes(): string[] {
  return screen
    .getAllByRole('button', { name: /^Edit color #[0-9A-F]{6}$/ })
    .map((button) => button.textContent ?? '')
}

function setInputFile(file: File): void {
  const input = document.querySelector<HTMLInputElement>('dialog input[type="file"]')
  if (!input) throw new Error('File input not found')
  Object.defineProperty(input, 'files', { configurable: true, value: [file] })
  fireEvent.change(input)
}

function getDialog(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Extract colors from image' })
}

function fakeImageResponse(
  overrides: { status?: number; contentType?: string; bytes?: Uint8Array<ArrayBuffer> } = {},
): Response {
  const status = overrides.status ?? 200
  const contentType = overrides.contentType ?? 'image/png'
  const bytes = overrides.bytes ?? new Uint8Array([1, 2, 3])
  const blob = new Blob([bytes], { type: contentType })
  const response = {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => {
        const key = name.toLowerCase()
        if (key === 'content-type') return contentType
        return null
      },
    },
    body: null,
    blob: async () => blob,
  }
  return response as unknown as Response
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
  mockedDecode.mockReset()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => 'blob:mock-thumbnail'),
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

async function openDialog(): Promise<HTMLElement> {
  await userEvent.setup().click(
    screen.getByRole('button', { name: 'Extract colors from image' }),
  )
  return getDialog()
}

describe('image extraction from URL', () => {
  it('shows the URL field and validates input before fetching', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    const dialog = await openDialog()

    const input = within(dialog).getByLabelText('Image URL')
    expect(input).toHaveAttribute('type', 'url')
    expect(within(dialog).getByText(/Fetched directly from the image host/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Load' })).toBeInTheDocument()

    await user.type(input, 'not a url')
    await user.click(within(dialog).getByRole('button', { name: 'Load' }))

    expect(fetchMock).not.toHaveBeenCalled()
    expect(mockedDecode).not.toHaveBeenCalled()
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Enter a full image URL starting with https://.',
    )
    expect(input).toHaveAttribute('aria-invalid', 'true')

    await user.clear(input)
    await user.type(input, 'ftp://example.com/photo.png')
    await user.click(within(dialog).getByRole('button', { name: 'Load' }))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Use an http:// or https:// image URL.',
    )
  })

  it('loads an image from a URL, submits with Enter, and applies the colors', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    const dialog = await openDialog()

    fetchMock.mockResolvedValueOnce(fakeImageResponse())
    mockedDecode.mockResolvedValueOnce(threeColorImage())

    const input = within(dialog).getByLabelText('Image URL')
    await user.type(input, 'https://example.com/photos/beach.png{Enter}')

    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [requestedUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(requestedUrl).toBe('https://example.com/photos/beach.png')
    expect(init).toMatchObject({
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    expect(mockedDecode).toHaveBeenCalledTimes(1)
    const decodedFile = mockedDecode.mock.calls[0][0] as File
    expect(decodedFile.name).toBe('beach.png')
    expect(decodedFile.type).toBe('image/png')

    expect(within(dialog).getByText('beach.png')).toBeInTheDocument()
    expect(within(dialog).getByAltText('Source image preview for beach.png')).toBeInTheDocument()
    // The URL form stays available while a result is shown.
    expect(within(dialog).getByLabelText('Image URL')).toHaveValue(
      'https://example.com/photos/beach.png',
    )

    await user.click(within(dialog).getByRole('button', { name: 'Apply to palette' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Extract colors from image' })).toBeNull(),
    )
    expect(getHexes()).toEqual(['#FF8800', '#8800FF', '#00FFFF'])
  })

  it('shows CORS/network failures inline and clears the error while editing', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    const dialog = await openDialog()

    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const input = within(dialog).getByLabelText('Image URL')
    await user.type(input, 'https://example.com/blocked.png')
    await user.click(within(dialog).getByRole('button', { name: 'Load' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent(/may block cross-origin downloads/)
    expect(within(dialog).getByRole('button', { name: 'Browse for an image' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeDisabled()

    // The loading view replaces the form, so re-query the re-rendered input.
    const retryInput = within(dialog).getByLabelText('Image URL')
    expect(retryInput).toHaveValue('https://example.com/blocked.png')
    expect(retryInput).toHaveAttribute('aria-invalid', 'true')

    await user.type(retryInput, 'x')
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(retryInput).not.toHaveAttribute('aria-invalid')
  })

  it('shows a clear error for non-image links and HTTP failures', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    const dialog = await openDialog()
    const input = within(dialog).getByLabelText('Image URL')
    const load = within(dialog).getByRole('button', { name: 'Load' })

    fetchMock.mockResolvedValueOnce(fakeImageResponse({ contentType: 'text/html' }))
    await user.type(input, 'https://example.com/page')
    await user.click(load)
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      `That link isn't a PNG, JPEG, WebP, or GIF image.`,
    )

    fetchMock.mockResolvedValueOnce(fakeImageResponse({ status: 404 }))
    const retryInput = within(dialog).getByLabelText('Image URL')
    expect(retryInput).toHaveValue('https://example.com/page')
    await user.clear(retryInput)
    await user.type(retryInput, 'https://example.com/missing.png')
    await user.click(within(dialog).getByRole('button', { name: 'Load' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "Couldn't load that image (HTTP 404).",
    )
  })

  it('aborts an in-flight URL fetch when the dialog closes', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    const dialog = await openDialog()

    let resolveFetch: (response: Response) => void = () => {}
    let receivedSignal: AbortSignal | undefined
    fetchMock.mockImplementationOnce((_input: string, init?: RequestInit) => {
      receivedSignal = init?.signal ?? undefined
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve
      })
    })

    await user.type(within(dialog).getByLabelText('Image URL'), 'https://example.com/slow.png')
    await user.click(within(dialog).getByRole('button', { name: 'Load' }))

    expect(within(dialog).getByText('Analyzing image…')).toBeInTheDocument()
    expect(within(dialog).getByText('slow.png')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(receivedSignal?.aborted).toBe(true)
    resolveFetch(fakeImageResponse())
    expect(mockedDecode).not.toHaveBeenCalled()
  })

  it('lets a new URL replace a local image and a local file replace a URL image', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    const dialog = await openDialog()

    mockedDecode.mockResolvedValueOnce(threeColorImage())
    setInputFile(imageFile('first.png'))
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )
    expect(within(dialog).getByText('first.png')).toBeInTheDocument()

    // Invalid URL while a result is shown reports the error but keeps the result.
    const input = within(dialog).getByLabelText('Image URL')
    await user.type(input, 'ftp://example.com/photo.png')
    await user.click(within(dialog).getByRole('button', { name: 'Load' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Use an http:// or https:// image URL.',
    )
    expect(within(dialog).getByText('first.png')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled()
    expect(fetchMock).not.toHaveBeenCalled()

    // A valid URL replaces the selected local image.
    await user.clear(input)
    fetchMock.mockResolvedValueOnce(fakeImageResponse())
    mockedDecode.mockResolvedValueOnce(threeColorImage())
    await user.type(input, 'https://example.com/second.jpg')
    await user.click(within(dialog).getByRole('button', { name: 'Load' }))
    await waitFor(() =>
      expect(within(dialog).getByText('second.jpg')).toBeInTheDocument(),
    )
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )
    expect(within(dialog).queryByText('first.png')).not.toBeInTheDocument()

    // A local file replaces the URL image.
    mockedDecode.mockResolvedValueOnce(threeColorImage())
    setInputFile(imageFile('third.webp', 'image/webp'))
    await waitFor(() =>
      expect(within(dialog).getByText('third.webp')).toBeInTheDocument(),
    )
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )
    expect(within(dialog).queryByText('second.jpg')).not.toBeInTheDocument()
  })

  it('shows the chosen image via "Choose another image" while a URL result is active', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    const dialog = await openDialog()

    fetchMock.mockResolvedValueOnce(fakeImageResponse())
    mockedDecode.mockResolvedValueOnce(threeColorImage())
    await user.type(
      within(dialog).getByLabelText('Image URL'),
      'https://example.com/photo.png',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Load' }))
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )

    expect(
      within(dialog).getByRole('button', { name: 'Choose another image' }),
    ).toBeInTheDocument()
  })
})
