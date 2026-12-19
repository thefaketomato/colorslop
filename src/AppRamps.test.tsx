import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { HISTORY_STORAGE_KEY, STORAGE_KEY } from './config'
import { contrastRatio } from './lib/color'
import { buildRamp, formatRampText } from './lib/ramps'

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF']
const HEX_BUTTON = /^Edit color #[0-9A-F]{6}$/

function setUrlPalette(colors: string[], extra = ''): void {
  const token = colors.map((hex) => hex.slice(1)).join('-')
  window.history.replaceState(null, '', `/?palette=${token}${extra}`)
}

function renderWithPalette(colors: string[] = BASE_PALETTE): void {
  setUrlPalette(colors)
  render(<App />)
}

function getHexes(): string[] {
  return screen
    .getAllByRole('button', { name: HEX_BUTTON })
    .map((button) => button.textContent ?? '')
}

function getUrlParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name)
}

function getRampTrigger(hex: string): HTMLElement {
  return screen.getByRole('button', { name: `Open shade and tint ramp for ${hex}` })
}

function getRampDialog(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Shade and tint ramp' })
}

function stubClipboard(writeText: (text: string) => Promise<void>) {
  const fn = vi.fn(writeText)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: fn },
  })
  return fn
}

function readStoredPalette(): {
  colors: string[]
  locked: boolean[]
} {
  return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')
}

function readStoredHistory(): Array<{ colors: string[] }> {
  const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY)
  if (!raw) return []
  return (JSON.parse(raw) as { entries: Array<{ colors: string[] }> }).entries
}

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(document, 'execCommand')
})

describe('shade and tint ramps', () => {
  it('opens a 50–900 ramp dialog from a swatch and copies single colors or the full ramp without touching the palette', async () => {
    const user = userEvent.setup()
    const writeText = stubClipboard(async () => undefined)
    renderWithPalette()
    const paletteBefore = window.localStorage.getItem(STORAGE_KEY)
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    const searchBefore = window.location.search
    const original = getHexes()

    await user.click(getRampTrigger('#FF0000'))
    const dialog = getRampDialog()
    expect(dialog).toHaveAttribute('open')
    expect(
      within(dialog).getByText('Color 1 of 3 · #FF0000 · 50–900 OKLCH scale'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText(/Tints lighten toward 50/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument()

    const expected = buildRamp('#FF0000')
    const items = within(dialog).getAllByRole('listitem')
    expect(items).toHaveLength(10)
    items.forEach((item, index) => {
      const entry = expected[index]
      expect(within(item).getByText(String(entry.step))).toBeInTheDocument()
      expect(
        within(item).getByRole('button', {
          name: `Copy step ${entry.step} color ${entry.hex}`,
        }),
      ).toBeInTheDocument()
      expect(
        within(item).getByRole('button', {
          name: `Apply ${entry.hex} (step ${entry.step})`,
        }),
      ).toBeEnabled()
      expect(item.style.getPropertyValue('--ramp-color')).toBe(entry.hex)
      expect(item.style.getPropertyValue('--ramp-ink')).toBe(entry.ink)
      expect(contrastRatio(entry.hex, entry.ink)).toBeGreaterThanOrEqual(4.5)
    })

    // Copy one ramp color: clipboard + inline status update, palette untouched.
    const middle = expected[5]
    const middleItem = items[5]
    await user.click(
      within(middleItem).getByRole('button', {
        name: `Copy step 500 color ${middle.hex}`,
      }),
    )
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(middle.hex))
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      `Copied ${middle.hex} (step 500)`,
    )
    expect(
      within(middleItem).getByRole('button', {
        name: `Copy step 500 color ${middle.hex}`,
      }),
    ).toHaveClass('is-copied')
    expect(getRampDialog()).toBeInTheDocument()
    expect(getHexes()).toEqual(original)
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(paletteBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    // Copy the full ramp as step/hex lines.
    const copyFull = within(dialog).getByRole('button', { name: 'Copy full ramp' })
    await user.click(copyFull)
    await waitFor(() =>
      expect(writeText).toHaveBeenLastCalledWith(formatRampText(expected)),
    )
    expect(within(dialog).getByRole('status')).toHaveTextContent('Copied 10-step ramp')
    expect(within(dialog).getByRole('button', { name: 'Ramp copied' })).toHaveClass(
      'is-copied',
    )
    expect(getRampDialog()).toBeInTheDocument()
    expect(getHexes()).toEqual(original)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(paletteBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)

    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getRampTrigger('#FF0000')).toHaveFocus()
  })

  it('reports clipboard failures without closing the dialog or changing the palette', async () => {
    const user = userEvent.setup()
    stubClipboard(async () => {
      throw new Error('denied')
    })
    renderWithPalette()
    const original = getHexes()
    await user.click(getRampTrigger('#FF0000'))
    const dialog = getRampDialog()
    const entry = buildRamp('#FF0000')[0]

    await user.click(
      within(dialog).getByRole('button', {
        name: `Copy step ${entry.step} color ${entry.hex}`,
      }),
    )
    await waitFor(() =>
      expect(within(dialog).getByRole('status')).toHaveTextContent(
        `Couldn't copy ${entry.hex}`,
      ),
    )
    expect(
      within(dialog).getByRole('button', {
        name: `Copy step ${entry.step} color ${entry.hex}`,
      }),
    ).not.toHaveClass('is-copied')

    await user.click(within(dialog).getByRole('button', { name: 'Copy full ramp' }))
    await waitFor(() =>
      expect(within(dialog).getByRole('status')).toHaveTextContent("Couldn't copy ramp"),
    )
    expect(within(dialog).getByRole('button', { name: 'Copy full ramp' })).toBeInTheDocument()
    expect(getRampDialog()).toBeInTheDocument()
    expect(getHexes()).toEqual(original)
  })

  it('uses original colors for ramps while color vision simulation is active', async () => {
    const user = userEvent.setup()
    const writeText = stubClipboard(async () => undefined)
    renderWithPalette()
    await user.click(screen.getByRole('button', { name: /^Color vision: / }))
    const visionPanel = screen.getByRole('complementary', {
      name: 'Color vision simulation',
    })
    await user.click(
      within(visionPanel).getByRole('radio', { name: /^Deuteranopia/ }),
    )

    await user.click(getRampTrigger('#FF0000'))
    const dialog = getRampDialog()
    expect(
      within(dialog).getByText('Color 1 of 3 · #FF0000 · 50–900 OKLCH scale'),
    ).toBeInTheDocument()
    const expected = buildRamp('#FF0000')[5]
    const items = within(dialog).getAllByRole('listitem')
    expect(items[5].style.getPropertyValue('--ramp-color')).toBe(expected.hex)
    await user.click(
      within(items[5]).getByRole('button', {
        name: `Copy step 500 color ${expected.hex}`,
      }),
    )
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expected.hex))

    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(getRampTrigger('#FF0000')).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Color vision: Deuteranopia' })).toBeInTheDocument()
    expect(
      screen.getByRole('complementary', { name: 'Color vision simulation' }),
    ).toBeInTheDocument()
  })

  it('applies a ramp color to the selected swatch only, preserving locks with undo, history, URL, and storage sync', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const original = getHexes()
    await user.click(screen.getByRole('button', { name: 'Lock color #FF0000' }))
    const lockedPaletteBefore = window.localStorage.getItem(STORAGE_KEY)
    const lockedHistoryBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)

    await user.click(getRampTrigger('#FF0000'))
    const dialog = getRampDialog()
    expect(within(dialog).getByText(/Locked/)).toBeInTheDocument()
    expect(within(dialog).getByText(/keeps it locked/)).toBeInTheDocument()
    const entry = buildRamp('#FF0000')[5]

    await user.click(
      within(dialog).getByRole('button', {
        name: `Apply ${entry.hex} (step 500)`,
      }),
    )

    expect(screen.queryByRole('dialog')).toBeNull()
    const updated = [entry.hex, original[1], original[2]]
    expect(getHexes()).toEqual(updated)
    expect(getUrlParam('palette')).toBe(updated.map((hex) => hex.slice(1)).join('-'))
    expect(readStoredPalette()).toMatchObject({
      colors: updated,
      locked: [true, false, false],
      harmony: 'auto',
      mood: 'auto',
    })
    expect(screen.getByRole('button', { name: `Unlock color ${entry.hex}` })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByText(`Applied step 500 · ${entry.hex}`)).toBeInTheDocument()

    // One undo snapshot, one durable history record, and focus back on the trigger.
    const undo = screen.getByRole('button', { name: 'Undo last change' })
    expect(undo).toBeEnabled()
    const historyAfterApply = readStoredHistory()
    expect(historyAfterApply).toHaveLength(1)
    expect(historyAfterApply[0].colors).toEqual(updated)
    expect(getRampTrigger(entry.hex)).toHaveFocus()
    expect(window.localStorage.getItem(STORAGE_KEY)).not.toBe(lockedPaletteBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).not.toBe(lockedHistoryBefore)

    await user.click(undo)
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Unlock color #FF0000' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(getUrlParam('palette')).toBe(original.map((hex) => hex.slice(1)).join('-'))
    expect(readStoredHistory()).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('disables the Apply button for a ramp step that is already the current color', async () => {
    const user = userEvent.setup()
    const stepHex = buildRamp('#FF0000')[5].hex
    renderWithPalette([stepHex, '#00FF00', '#0000FF'])
    await user.click(getRampTrigger(stepHex))
    const dialog = getRampDialog()
    const currentButtons = within(dialog)
      .getAllByRole('button')
      .filter((button) => button.textContent === 'Current')
    expect(currentButtons).toHaveLength(1)
    expect(currentButtons[0]).toBeDisabled()
    expect(
      within(dialog).getByRole('button', {
        name: `Current color ${stepHex} (step 500)`,
      }),
    ).toBeDisabled()
  })

  it('closes via close, Escape/cancel, and backdrop click without changes and pauses palette shortcuts', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const original = getHexes()
    const storageBefore = window.localStorage.getItem(STORAGE_KEY)
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    const searchBefore = window.location.search

    await user.click(getRampTrigger('#FF0000'))
    expect(getRampDialog()).toBeInTheDocument()

    // Palette shortcuts are ignored while the modal ramp dialog is open.
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' })
    fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true })
    expect(getHexes()).toEqual(original)
    expect(getRampDialog()).toBeInTheDocument()

    await user.click(
      within(getRampDialog()).getByRole('button', { name: 'Close shade and tint ramp' }),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getRampTrigger('#FF0000')).toHaveFocus()

    await user.click(getRampTrigger('#FF0000'))
    fireEvent(getRampDialog(), new Event('cancel', { bubbles: false, cancelable: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getRampTrigger('#FF0000')).toHaveFocus()

    await user.click(getRampTrigger('#FF0000'))
    fireEvent.click(getRampDialog())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getRampTrigger('#FF0000')).toHaveFocus()

    expect(getHexes()).toEqual(original)
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('generates on Space after closing the ramp dialog instead of reopening it', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const original = getHexes()
    const trigger = getRampTrigger('#FF0000')

    await user.click(trigger)
    await user.click(within(getRampDialog()).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger).toHaveFocus()

    await user.keyboard(' ')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger).not.toHaveFocus()
    const generated = getHexes()
    expect(generated).not.toEqual(original)

    // The trigger still opens the ramp normally when focused later.
    getRampTrigger(generated[0]).focus()
    await user.keyboard(' ')
    expect(getRampDialog()).toBeInTheDocument()
  })
})
