import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { HISTORY_STORAGE_KEY, STORAGE_KEY } from './config'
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

function pixelsFromColors(entries: ReadonlyArray<{ rgb: readonly [number, number, number]; count: number }>): DecodedImage {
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

function fiveColorImage(): DecodedImage {
  return pixelsFromColors([
    { rgb: [255, 0, 0], count: 8 },
    { rgb: [0, 255, 0], count: 7 },
    { rgb: [0, 0, 255], count: 6 },
    { rgb: ORANGE, count: 5 },
    { rgb: CYAN, count: 4 },
  ])
}

function imageFile(name = 'photo.png'): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' })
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

function chipLabels(dialog: HTMLElement): Array<string | null> {
  return within(dialog)
    .getAllByRole('button', { name: /^Copy #/ })
    .map((chip) => chip.getAttribute('aria-label'))
}

function getMarkerButtons(dialog: HTMLElement): HTMLElement[] {
  return within(dialog)
    .getAllByRole('button', { name: /^Image color \d+ marker, #[0-9A-F]{6}$/ })
}

function mockPreviewRect(dialog: HTMLElement, width = 120, height = 10): HTMLElement {
  const preview = dialog.querySelector('.extract-preview') as HTMLElement
  expect(preview).not.toBeNull()
  vi.spyOn(preview, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width,
    height,
    right: width,
    bottom: height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect)
  return preview
}

async function openReadyDialog(image: DecodedImage): Promise<HTMLElement> {
  mockedDecode.mockResolvedValueOnce(image)
  await userEvent.setup().click(screen.getByRole('button', { name: 'Extract colors from image' }))
  const dialog = getDialog()
  setInputFile(imageFile())
  await waitFor(() =>
    expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
  )
  return dialog
}

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
  mockedDecode.mockReset()
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => 'blob:mock-preview'),
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  })
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(document, 'execCommand')
  vi.restoreAllMocks()
})

describe('image picker variations', () => {
  it('changes variations while keeping locked swatches fixed and leaves committed state untouched', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Lock color #00FF00' }))
    const committedHexes = getHexes()
    const committedStorage = window.localStorage.getItem(STORAGE_KEY)
    const committedHistory = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    const committedUrl = window.location.href

    mockedDecode.mockResolvedValueOnce(fiveColorImage())
    await user.click(screen.getByRole('button', { name: 'Extract colors from image' }))
    const dialog = getDialog()
    setInputFile(imageFile('five.png'))
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )

    const slider = within(dialog).getByRole('slider', { name: 'Variation' }) as HTMLInputElement
    expect(slider).toHaveValue('1')
    expect(slider).toHaveAttribute('aria-valuetext', 'Variation 1 of 40')
    expect(within(dialog).getByText('1 / 40')).toBeInTheDocument()
    const initialChips = chipLabels(dialog)
    expect(initialChips[1]).toBe('Copy #00FF00 (locked color)')
    expect(getMarkerButtons(dialog)).toHaveLength(2)

    let changedValue: string | null = null
    for (let value = 2; value <= 10; value += 1) {
      fireEvent.change(slider, { target: { value: String(value) } })
      const nextChips = chipLabels(dialog)
      expect(nextChips[1]).toBe('Copy #00FF00 (locked color)')
      if (nextChips.join('|') !== initialChips.join('|')) {
        changedValue = String(value)
        expect(within(dialog).getByText(`${value} / 40`)).toBeInTheDocument()
        expect(slider).toHaveAttribute('aria-valuetext', `Variation ${value} of 40`)
        expect(getMarkerButtons(dialog)).toHaveLength(2)
        break
      }
    }
    expect(changedValue).not.toBeNull()

    // Moving the slider is draft-only.
    expect(getHexes()).toEqual(committedHexes)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(committedStorage)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(committedHistory)
    expect(window.location.href).toBe(committedUrl)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    fireEvent.change(slider, { target: { value: '1' } })
    expect(chipLabels(dialog)).toEqual(initialChips)
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(getHexes()).toEqual(committedHexes)
  })
})

describe('image color markers and manual eyedropper', () => {
  it('syncs marker/chip hover/focus, samples via click and marker drag, resets edits, and applies one undoable palette', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    const committedHexes = getHexes()
    const committedStorage = window.localStorage.getItem(STORAGE_KEY)
    const committedHistory = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    const committedUrl = window.location.href

    const dialog = await openReadyDialog(threeColorImage())
    const preview = mockPreviewRect(dialog)
    const chips = () =>
      within(dialog).getAllByRole('button', { name: /^Copy #/ }) as HTMLButtonElement[]
    let markers = getMarkerButtons(dialog)
    expect(markers).toHaveLength(3)
    expect(markers.map((marker) => marker.getAttribute('aria-label'))).toEqual([
      'Image color 1 marker, #FF8800',
      'Image color 2 marker, #8800FF',
      'Image color 3 marker, #00FFFF',
    ])
    expect(chips()[0]).toHaveClass('is-active')

    // Focusing a marker highlights its chip and makes that image color active.
    act(() => markers[1].focus())
    expect(markers[1]).toHaveClass('is-active')
    expect(markers[1]).toHaveClass('is-highlighted')
    expect(chips()[1]).toHaveClass('is-active')
    expect(chips()[1]).toHaveClass('is-highlighted')
    // Moving focus to a chip updates the active marker and highlight.
    act(() => chips()[0].focus())
    expect(markers[0]).toHaveClass('is-active')
    expect(markers[0]).toHaveClass('is-highlighted')
    expect(chips()[0]).toHaveClass('is-active')
    expect(chips()[0]).toHaveClass('is-highlighted')
    expect(chips()[1]).not.toHaveClass('is-highlighted')

    // Click the preview to sample pixel 1 (orange) into the active color 2.
    act(() => chips()[1].focus())
    fireEvent.pointerDown(preview, {
      pointerId: 1,
      button: 0,
      clientX: 12,
      clientY: 5,
      pointerType: 'mouse',
    })
    fireEvent.pointerUp(preview, { pointerId: 1, clientX: 12, clientY: 5 })
    expect(chipLabels(dialog)).toEqual([
      'Copy #FF8800',
      'Copy #FF8800',
      'Copy #00FFFF',
    ])
    markers = getMarkerButtons(dialog)
    expect(markers[1].getAttribute('aria-label')).toBe('Image color 2 marker, #FF8800')
    expect(markers[1].style.left).toBe('10%')
    expect(markers[1].style.top).toBe('50%')
    expect(within(dialog).getByRole('button', { name: 'Reset edits' })).toBeInTheDocument()

    // Reset edits restores the variation draft and clears manual markers.
    await user.click(within(dialog).getByRole('button', { name: 'Reset edits' }))
    expect(chipLabels(dialog)).toEqual([
      'Copy #FF8800',
      'Copy #8800FF',
      'Copy #00FFFF',
    ])
    expect(within(dialog).queryByRole('button', { name: 'Reset edits' })).not.toBeInTheDocument()

    // Drag marker 1 to x = 50% (pixel 6, purple) to update image color 1.
    markers = getMarkerButtons(dialog)
    fireEvent.pointerDown(markers[0], {
      pointerId: 2,
      button: 0,
      clientX: 5,
      clientY: 5,
      pointerType: 'mouse',
    })
    expect(markers[0]).toHaveClass('is-active')
    fireEvent.pointerMove(markers[0], {
      pointerId: 2,
      clientX: 60,
      clientY: 5,
      pointerType: 'mouse',
    })
    fireEvent.pointerUp(markers[0], { pointerId: 2, clientX: 60, clientY: 5 })
    expect(chipLabels(dialog)).toEqual([
      'Copy #8800FF',
      'Copy #8800FF',
      'Copy #00FFFF',
    ])
    markers = getMarkerButtons(dialog)
    expect(markers[0].getAttribute('aria-label')).toBe('Image color 1 marker, #8800FF')
    expect(markers[0].style.left).toBe('50%')
    expect(markers[0].style.top).toBe('50%')

    // Draft sampling has not touched palette, URL, storage, or history.
    expect(getHexes()).toEqual(committedHexes)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(committedStorage)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(committedHistory)
    expect(window.location.href).toBe(committedUrl)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    await user.click(within(dialog).getByRole('button', { name: 'Apply to palette' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getHexes()).toEqual(['#8800FF', '#8800FF', '#00FFFF'])
    expect(new URLSearchParams(window.location.search).get('palette')).toBe(
      '8800FF-8800FF-00FFFF',
    )
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()
    expect(JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}').entries).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(committedHexes)
  })

  it('resets manual edits on variation/count/image changes and discards drafts on Cancel', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    const dialog = await openReadyDialog(threeColorImage())
    const preview = mockPreviewRect(dialog)
    const chips = () => within(dialog).getAllByRole('button', { name: /^Copy #/ })

    // Sample pixel 1 (orange) into image color 2.
    act(() => chips()[1].focus())
    fireEvent.pointerDown(preview, {
      pointerId: 3,
      button: 0,
      clientX: 12,
      clientY: 5,
      pointerType: 'mouse',
    })
    fireEvent.pointerUp(preview, { pointerId: 3 })
    expect(chipLabels(dialog)[1]).toBe('Copy #FF8800')
    expect(within(dialog).getByRole('button', { name: 'Reset edits' })).toBeInTheDocument()

    // Changing palette size clears manual edits.
    await user.click(within(dialog).getByRole('button', { name: 'Increase palette size' }))
    expect(within(dialog).queryByRole('button', { name: 'Reset edits' })).not.toBeInTheDocument()
    expect(chipLabels(dialog)[1]).toBe('Copy #8800FF')

    // Sampling again, then changing variation clears manual edits.
    const previewTwo = mockPreviewRect(dialog)
    fireEvent.pointerDown(previewTwo, {
      pointerId: 4,
      button: 0,
      clientX: 60,
      clientY: 5,
      pointerType: 'mouse',
    })
    fireEvent.pointerUp(previewTwo, { pointerId: 4 })
    expect(chipLabels(dialog)[0]).toBe('Copy #8800FF')
    const slider = within(dialog).getByRole('slider', { name: 'Variation' })
    fireEvent.change(slider, { target: { value: '2' } })
    expect(within(dialog).queryByRole('button', { name: 'Reset edits' })).not.toBeInTheDocument()

    // Sampling again, then replacing the image clears edits and resets variation.
    const previewThree = mockPreviewRect(dialog)
    fireEvent.pointerDown(previewThree, {
      pointerId: 5,
      button: 0,
      clientX: 12,
      clientY: 5,
      pointerType: 'mouse',
    })
    fireEvent.pointerUp(previewThree, { pointerId: 5 })
    expect(within(dialog).getByRole('button', { name: 'Reset edits' })).toBeInTheDocument()
    mockedDecode.mockResolvedValueOnce(threeColorImage())
    setInputFile(imageFile('second.png'))
    await waitFor(() => expect(within(dialog).getByText('second.png')).toBeInTheDocument())
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )
    expect(within(dialog).getByRole('slider', { name: 'Variation' })).toHaveValue('1')
    expect(within(dialog).queryByRole('button', { name: 'Reset edits' })).not.toBeInTheDocument()

    // Cancel discards the varied/sampled draft entirely.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getHexes()).toEqual(BASE_PALETTE)
    expect(window.location.search).toBe('?palette=FF0000-00FF00-0000FF')
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('shows a decode/extraction error for fully transparent images and keeps Apply disabled', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Extract colors from image' }))
    const dialog = getDialog()
    const transparent = pixelsFromColors([{ rgb: ORANGE, count: 3 }])
    transparent.pixels.fill(0, 3, 4)
    transparent.pixels.fill(0, 7, 8)
    transparent.pixels.fill(0, 11, 12)
    transparent.pixels.fill(0, 15, 16)
    // pixelsFromColors only sets alpha 255; clear alpha for every pixel.
    for (let index = 0; index < transparent.pixels.length; index += 4) {
      transparent.pixels[index + 3] = 0
    }
    mockedDecode.mockResolvedValueOnce(transparent)
    setInputFile(imageFile('transparent.png'))
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'This image has no visible pixels.',
      ),
    )
    expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeDisabled()
  })
})
