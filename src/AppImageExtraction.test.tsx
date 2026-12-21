import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { HISTORY_STORAGE_KEY, STORAGE_KEY } from './config'
import { ImageDecodeError, decodeImageFile } from './lib/imageDecode'
import type { DecodedImage } from './lib/imageDecode'
import {
  DEFAULT_EXTRACTION_SEED,
  extractPaletteFromRgba,
} from './lib/imageExtract'

vi.mock('./lib/imageDecode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lib/imageDecode')>()
  return { ...actual, decodeImageFile: vi.fn() }
})

const mockedDecode = vi.mocked(decodeImageFile)

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF']
const EXTRACTED_HEXES = ['#FF8800', '#8800FF', '#00FFFF']

type Rgb = readonly [number, number, number]

const ORANGE: Rgb = [255, 136, 0]
const PURPLE: Rgb = [136, 0, 255]
const CYAN: Rgb = [0, 255, 255]

function pixelsFromColors(entries: ReadonlyArray<{ rgb: Rgb; count: number }>): DecodedImage {
  const pixels: Rgb[] = []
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

/** A three-color image with distinct dominance weights: orange > purple > cyan. */
function threeColorImage(): DecodedImage {
  return pixelsFromColors([
    { rgb: ORANGE, count: 5 },
    { rgb: PURPLE, count: 4 },
    { rgb: CYAN, count: 3 },
  ])
}

/** A deterministic 8x8 RGB gradient whose k-means result depends noticeably on the seed. */
function gradientImage(): DecodedImage {
  const width = 8
  const height = 8
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4
      data[index] = Math.round((x / (width - 1)) * 255)
      data[index + 1] = Math.round((y / (height - 1)) * 255)
      data[index + 2] = Math.round(((x + y) / (width + height - 2)) * 255)
      data[index + 3] = 255
    }
  }
  return { width, height, pixels: data, originalWidth: width, originalHeight: height }
}

function gradientColors(seed: number, count = 3): string[] {
  const image = gradientImage()
  return extractPaletteFromRgba(image.pixels, image.width, image.height, { count, seed }).colors
}

function gradientChipLabels(seed: number, count = 3): string[] {
  return gradientColors(seed, count).map((hex) => `Copy ${hex}`)
}

function imageFile(name = 'photo.png', type = 'image/png'): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type })
}

function setUrlPalette(colors: string[] = BASE_PALETTE.slice(0, 3), extra = ''): void {
  const token = colors.map((hex) => hex.slice(1)).join('-')
  window.history.replaceState(null, '', `/?palette=${token}${extra}`)
}

function getUrlParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name)
}

function getHexes(): string[] {
  return screen
    .getAllByRole('button', { name: /^Edit color #[0-9A-F]{6}$/ })
    .map((button) => button.textContent ?? '')
}

function getFileInput(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('dialog input[type="file"]')
  if (!input) throw new Error('File input not found')
  return input
}

function setInputFile(file: File): void {
  const input = getFileInput()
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

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
  mockedDecode.mockReset()
  // jsdom/Vitest cannot create object URLs for Blob instances; stub them out.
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
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(document, 'execCommand')
})

describe('image extraction dialog basics', () => {
  it('opens from the toolbar, exposes empty state, suppresses shortcuts, and restores focus on close', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)

    const trigger = screen.getByRole('button', { name: 'Extract colors from image' })
    await user.click(trigger)
    const dialog = getDialog()

    expect(within(dialog).getByText('Extract colors from image')).toBeInTheDocument()
    expect(within(dialog).getByText(/images are never uploaded/i)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Browse for an image' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeDisabled()

    // Palette shortcuts are suspended while the modal is open.
    const original = getHexes()
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' })
    fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true })
    expect(getHexes()).toEqual(original)
    expect(getDialog()).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(getHexes()).toEqual(original)

    // Native cancel event (Escape in real browsers).
    await user.click(trigger)
    fireEvent(getDialog(), new Event('cancel', { bubbles: false, cancelable: true }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    // Backdrop click targets the dialog element itself.
    await user.click(trigger)
    fireEvent.click(getDialog())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    // Close button as well.
    await user.click(trigger)
    await user.click(
      within(getDialog()).getByRole('button', { name: 'Close image extraction' }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    // Space after closing generates new colors instead of reopening the dialog.
    await user.keyboard(' ')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).not.toHaveFocus()
    expect(getHexes()).not.toEqual(original)
  })

  it('shows the unlock hint instead of opening when every color is locked', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)

    for (const hex of BASE_PALETTE.slice(0, 3)) {
      await user.click(screen.getByRole('button', { name: `Lock color ${hex}` }))
    }
    await user.click(screen.getByRole('button', { name: 'Extract colors from image' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'All colors are locked. Unlock a color to extract colors from an image.',
    )
  })
})

describe('extracting and applying colors', () => {
  it('extracts colors, previews/copies them, applies as one undoable step, and keeps settings', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })

    setUrlPalette(BASE_PALETTE.slice(0, 3), '&harmony=triadic&mood=vivid')
    render(<App />)
    mockedDecode.mockResolvedValue(threeColorImage())

    const trigger = screen.getByRole('button', { name: 'Extract colors from image' })
    await user.click(trigger)
    const dialog = getDialog()
    setInputFile(imageFile('photo.png'))

    expect(within(dialog).getByText('Analyzing image…')).toBeInTheDocument()
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )

    expect(mockedDecode).toHaveBeenCalledTimes(1)
    expect(within(dialog).getByText('photo.png')).toBeInTheDocument()
    expect(within(dialog).getByText('3 colors from image')).toBeInTheDocument()
    expect(within(dialog).queryByText(/Limited colors/)).not.toBeInTheDocument()

    const chips = within(dialog).getAllByRole('button', { name: /^Copy #/ })
    expect(chips.map((chip) => chip.getAttribute('aria-label'))).toEqual(
      EXTRACTED_HEXES.map((hex) => `Copy ${hex}`),
    )

    // Copy from the preview uses inline feedback inside the dialog.
    await user.click(chips[0])
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('#FF8800'))
    await waitFor(() => expect(chips[0]).toHaveClass('is-copied'))
    expect(within(dialog).getByRole('status')).toHaveTextContent('Copied #FF8800')

    await user.click(within(dialog).getByRole('button', { name: 'Apply to palette' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(getHexes()).toEqual(EXTRACTED_HEXES)
    expect(getUrlParam('palette')).toBe('FF8800-8800FF-00FFFF')
    expect(getUrlParam('harmony')).toBe('triadic')
    expect(getUrlParam('mood')).toBe('vivid')
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Vivid' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Palette updated from image')

    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')
    expect(stored.colors).toEqual(EXTRACTED_HEXES)
    expect(stored.harmony).toBe('triadic')
    expect(stored.mood).toBe('vivid')
    const history = JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}')
    expect(history.version).toBe(1)
    expect(history.entries[0].colors).toEqual(EXTRACTED_HEXES)
    expect(history.entries[0].harmony).toBe('triadic')
    expect(history.entries[0].mood).toBe('vivid')

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(BASE_PALETTE.slice(0, 3))
    expect(getUrlParam('palette')).toBe('FF0000-00FF00-0000FF')
    expect(getUrlParam('harmony')).toBe('triadic')
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
  })

  it('includes locked colors in the count, keeps them in place, and grows or shrinks the palette', async () => {
    const user = userEvent.setup()
    setUrlPalette(BASE_PALETTE.slice(0, 5))
    render(<App />)
    mockedDecode.mockResolvedValue(threeColorImage())

    await user.click(screen.getByRole('button', { name: 'Lock color #00FF00' }))
    await user.click(screen.getByRole('button', { name: 'Lock color #FFFF00' }))
    await user.click(screen.getByRole('button', { name: 'Extract colors from image' }))
    const dialog = getDialog()
    setInputFile(imageFile('swatch.png'))

    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )

    // Default target = current size (5): 2 locked + 3 image colors kept in place.
    expect(within(dialog).getByText('2 locked · 3 from image')).toBeInTheDocument()
    expect(chipLabels(dialog)).toEqual([
      'Copy #FF8800',
      'Copy #00FF00 (locked color)',
      'Copy #8800FF',
      'Copy #FFFF00 (locked color)',
      'Copy #00FFFF',
    ])

    // Shrink to 4: the rightmost unlocked slot is removed before rebuilding.
    await user.click(within(dialog).getByRole('button', { name: 'Decrease palette size' }))
    expect(within(dialog).getByText('2 locked · 2 from image')).toBeInTheDocument()
    const shrunk = chipLabels(dialog)
    expect(shrunk).toHaveLength(4)
    expect(shrunk[1]).toBe('Copy #00FF00 (locked color)')
    expect(shrunk[3]).toBe('Copy #FFFF00 (locked color)')

    // Shrink to the minimum (locked + 1 = 3): one image color fills the first slot.
    await user.click(within(dialog).getByRole('button', { name: 'Decrease palette size' }))
    expect(within(dialog).getByText('2 locked · 1 from image')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Decrease palette size' })).toBeDisabled()
    const minimal = chipLabels(dialog)
    expect(minimal).toHaveLength(3)
    expect(minimal[0]).toMatch(/^Copy #[0-9A-F]{6}$/)
    expect(minimal[1]).toBe('Copy #00FF00 (locked color)')
    expect(minimal[2]).toBe('Copy #FFFF00 (locked color)')

    // Grow to 6: three clusters + one tonal variation, with two slots appended.
    const increase = within(dialog).getByRole('button', { name: 'Increase palette size' })
    await user.click(increase)
    await user.click(increase)
    await user.click(increase)
    expect(within(dialog).getByText('2 locked · 4 from image')).toBeInTheDocument()
    const grown = chipLabels(dialog)
    expect(grown).toHaveLength(6)
    expect(grown.slice(0, 5)).toEqual([
      'Copy #FF8800',
      'Copy #00FF00 (locked color)',
      'Copy #8800FF',
      'Copy #FFFF00 (locked color)',
      'Copy #00FFFF',
    ])
    expect(grown[5]).toMatch(/^Copy #[0-9A-F]{6}$/)
    expect(
      within(dialog).getByText('Limited colors in the image — added tonal variations.'),
    ).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Apply to palette' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    const finalHexes = getHexes()
    expect(finalHexes).toHaveLength(6)
    expect(finalHexes.slice(0, 5)).toEqual([
      '#FF8800',
      '#00FF00',
      '#8800FF',
      '#FFFF00',
      '#00FFFF',
    ])
    expect(finalHexes[5]).toMatch(/^#[0-9A-F]{6}$/)
    expect(screen.getByRole('button', { name: 'Unlock color #00FF00' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock color #FFFF00' })).toBeInTheDocument()
    expect(getUrlParam('palette')?.split('-')).toHaveLength(6)
    expect(screen.getByRole('status')).toHaveTextContent('Palette updated from image')

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(BASE_PALETTE.slice(0, 5))
    expect(screen.getByRole('button', { name: 'Unlock color #00FF00' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock color #FFFF00' })).toBeInTheDocument()
  })

  it('shows inline errors for unsupported and unreadable files and recovers on retry', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Extract colors from image' }))
    const dialog = getDialog()

    setInputFile(new File(['hello'], 'notes.txt', { type: 'text/plain' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Unsupported file. Choose a PNG, JPEG, WebP, or GIF image.',
    )
    expect(mockedDecode).not.toHaveBeenCalled()
    expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Choose another image' })).toBeInTheDocument()

    mockedDecode.mockRejectedValueOnce(
      new ImageDecodeError(
        'decode-failed',
        "Couldn't read that image. Try another PNG, JPEG, WebP, or GIF file.",
      ),
    )
    setInputFile(imageFile('broken.png'))
    await waitFor(() => expect(mockedDecode).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent("Couldn't read that image"),
    )
    expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeDisabled()

    mockedDecode.mockResolvedValueOnce(threeColorImage())
    setInputFile(imageFile('good.png'))
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(within(dialog).getByText('good.png')).toBeInTheDocument()
    expect(chipLabels(dialog)).toEqual(EXTRACTED_HEXES.map((hex) => `Copy ${hex}`))

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getHexes()).toEqual(BASE_PALETTE.slice(0, 3))
  })
})

describe('extraction seed control', () => {
  it('shows the default seed, randomizes with the dice button, and applies manual seeds', async () => {
    const user = userEvent.setup()
    setUrlPalette(BASE_PALETTE.slice(0, 3))
    render(<App />)
    mockedDecode.mockResolvedValue(gradientImage())

    await user.click(screen.getByRole('button', { name: 'Extract colors from image' }))
    const dialog = getDialog()
    setInputFile(imageFile('gradient.png'))
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )

    const seedInput = within(dialog).getByRole('textbox', { name: 'Seed' })
    expect(seedInput).toHaveValue(String(DEFAULT_EXTRACTION_SEED))
    expect(seedInput).not.toHaveAttribute('aria-invalid')
    const defaultChips = gradientChipLabels(DEFAULT_EXTRACTION_SEED)
    expect(chipLabels(dialog)).toEqual(defaultChips)

    // The dice button rolls a new seed and immediately recomputes the preview.
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue((123 + 0.5) / 0x100000000)
    await user.click(within(dialog).getByRole('button', { name: 'Randomize seed' }))
    const seed123Chips = gradientChipLabels(123)
    expect(randomSpy).toHaveBeenCalledTimes(1)
    expect(seedInput).toHaveValue('123')
    expect(seedInput).not.toHaveAttribute('aria-invalid')
    expect(seed123Chips).not.toEqual(defaultChips)
    expect(chipLabels(dialog)).toEqual(seed123Chips)

    // Manual entry updates live, accepts leading zeros, and normalizes on blur.
    await user.clear(seedInput)
    await user.type(seedInput, '0001')
    expect(seedInput).toHaveValue('0001')
    expect(chipLabels(dialog)).toEqual(gradientChipLabels(1))
    fireEvent.blur(seedInput)
    expect(seedInput).toHaveValue('1')

    // Invalid input is marked invalid without changing the palette, then reverts on blur.
    await user.clear(seedInput)
    await user.type(seedInput, 'nope')
    expect(seedInput).toHaveAttribute('aria-invalid', 'true')
    expect(chipLabels(dialog)).toEqual(gradientChipLabels(1))
    fireEvent.blur(seedInput)
    expect(seedInput).toHaveValue('1')
    expect(seedInput).not.toHaveAttribute('aria-invalid')

    // Out-of-range seeds are rejected the same way and revert on Enter.
    fireEvent.change(seedInput, { target: { value: '4294967296' } })
    expect(seedInput).toHaveValue('4294967296')
    expect(seedInput).toHaveAttribute('aria-invalid', 'true')
    expect(chipLabels(dialog)).toEqual(gradientChipLabels(1))
    await user.keyboard('{Enter}')
    expect(seedInput).toHaveValue('1')
    expect(seedInput).not.toHaveAttribute('aria-invalid')

    // Rolling the current seed falls back to the next seed so the palette always updates.
    randomSpy.mockReturnValue((1 + 0.5) / 0x100000000)
    await user.click(within(dialog).getByRole('button', { name: 'Randomize seed' }))
    expect(seedInput).toHaveValue('2')
    expect(chipLabels(dialog)).toEqual(gradientChipLabels(2))

    await user.click(within(dialog).getByRole('button', { name: 'Apply to palette' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getHexes()).toEqual(gradientColors(2))
  })

  it('keeps a chosen seed when replacing the image and resets on reopen', async () => {
    const user = userEvent.setup()
    setUrlPalette(BASE_PALETTE.slice(0, 3))
    render(<App />)
    mockedDecode.mockResolvedValue(gradientImage())

    const trigger = screen.getByRole('button', { name: 'Extract colors from image' })
    await user.click(trigger)
    const dialog = getDialog()
    setInputFile(imageFile('first.png'))
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )

    const seedInput = within(dialog).getByRole('textbox', { name: 'Seed' })
    fireEvent.change(seedInput, { target: { value: '123' } })
    expect(chipLabels(dialog)).toEqual(gradientChipLabels(123))

    setInputFile(imageFile('second.png'))
    await waitFor(() => expect(within(dialog).getByText('second.png')).toBeInTheDocument())
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )
    expect(within(dialog).getByRole('textbox', { name: 'Seed' })).toHaveValue('123')
    expect(chipLabels(dialog)).toEqual(gradientChipLabels(123))

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await user.click(trigger)
    setInputFile(imageFile('third.png'))
    await waitFor(() =>
      expect(within(getDialog()).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )
    expect(within(getDialog()).getByRole('textbox', { name: 'Seed' })).toHaveValue(
      String(DEFAULT_EXTRACTION_SEED),
    )
    expect(chipLabels(getDialog())).toEqual(gradientChipLabels(DEFAULT_EXTRACTION_SEED))
  })
})

describe('global paste and drop import', () => {
  it('opens from a pasted image, ignores text and hex-input pastes, and pastes inside the dialog', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    mockedDecode.mockResolvedValue(threeColorImage())
    render(<App />)

    const trigger = screen.getByRole('button', { name: 'Extract colors from image' })
    const pasted = imageFile('pasted.png')
    const clipboardWithImage = {
      items: [{ kind: 'file', type: 'image/png', getAsFile: () => pasted }],
      files: [pasted],
    }

    // Text-only paste does nothing.
    fireEvent.paste(document.body, {
      clipboardData: { items: [{ kind: 'string', type: 'text/plain' }], files: [] },
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Pasting while editing a hex value is ignored.
    await user.click(screen.getByRole('button', { name: 'Edit color #FF0000' }))
    const hexInput = screen.getByRole('textbox', { name: 'Hex code for color 1' })
    fireEvent.paste(hexInput, { clipboardData: clipboardWithImage })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockedDecode).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')

    // Pasting an image on the page opens the dialog immediately in loading state.
    fireEvent.paste(document.body, { clipboardData: clipboardWithImage })
    const dialog = await screen.findByRole('dialog', { name: 'Extract colors from image' })
    await waitFor(() => expect(within(dialog).getByText('pasted.png')).toBeInTheDocument())
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )
    expect(mockedDecode).toHaveBeenCalledTimes(1)
    expect(chipLabels(dialog)).toEqual(EXTRACTED_HEXES.map((hex) => `Copy ${hex}`))

    // Pasting another image while the dialog is open replaces the source.
    const second = imageFile('second.png')
    fireEvent.paste(dialog, {
      clipboardData: {
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => second }],
        files: [second],
      },
    })
    await waitFor(() => expect(mockedDecode).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(within(dialog).getByText('second.png')).toBeInTheDocument())
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('shows the drop overlay during file drags, opens on drop, and rejects non-image drops', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    mockedDecode.mockResolvedValue(threeColorImage())
    render(<App />)

    const dropFile = imageFile('dropped.png')
    const dragEnterWithFiles = { dataTransfer: { types: ['Files'], files: [] } }

    fireEvent.dragEnter(window, dragEnterWithFiles)
    expect(screen.getByText('Drop an image to extract colors')).toBeInTheDocument()

    // Nested drag enter/leave events keep the overlay until the depth reaches zero.
    fireEvent.dragEnter(window, dragEnterWithFiles)
    fireEvent.dragLeave(window)
    expect(screen.getByText('Drop an image to extract colors')).toBeInTheDocument()
    fireEvent.dragLeave(window)
    expect(screen.queryByText('Drop an image to extract colors')).not.toBeInTheDocument()

    fireEvent.dragEnter(window, dragEnterWithFiles)
    fireEvent.drop(window, { dataTransfer: { types: ['Files'], files: [dropFile] } })
    expect(screen.queryByText('Drop an image to extract colors')).not.toBeInTheDocument()

    const dialog = await screen.findByRole('dialog', { name: 'Extract colors from image' })
    await waitFor(() => expect(within(dialog).getByText('dropped.png')).toBeInTheDocument())
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Apply to palette' })).toBeEnabled(),
    )
    expect(mockedDecode).toHaveBeenCalledTimes(1)

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Dropping a non-image file is rejected with a toast and no dialog.
    const textFile = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    fireEvent.drop(window, { dataTransfer: { types: ['Files'], files: [textFile] } })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Drop a PNG, JPEG, WebP, or GIF image.',
    )
  })
})
