import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { HISTORY_STORAGE_KEY, STORAGE_KEY } from './config'
import { contrastRatio, hsvToHex } from './lib/color'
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

function getEditorTrigger(hex: string): HTMLElement {
  return screen.getByRole('button', { name: `Open color editor for ${hex}` })
}

function getEditorDialog(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Edit color' })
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
  vi.restoreAllMocks()
})

function mockEditorMapRects(dialog: HTMLElement): void {
  const wheel = dialog.querySelector('.insights-wheel') as HTMLElement
  vi.spyOn(wheel, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 200,
    height: 200,
    right: 200,
    bottom: 200,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect)
  const valuePlot = dialog.querySelector('.insights-value-scale__plot') as HTMLElement
  vi.spyOn(valuePlot, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 60,
    height: 200,
    right: 60,
    bottom: 200,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect)
}

describe('unified color editor', () => {
  it('opens from one swatch action with a 50–900 ramp and copies colors without touching the palette', async () => {
    const user = userEvent.setup()
    const writeText = stubClipboard(async () => undefined)
    renderWithPalette()
    const paletteBefore = window.localStorage.getItem(STORAGE_KEY)
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    const searchBefore = window.location.search
    const original = getHexes()

    const firstSwatch = screen
      .getAllByRole('group', { name: /^Color \d+ of 3:/ })[0]
    expect(
      within(firstSwatch).queryByRole('button', { name: /^Open color picker/ }),
    ).toBeNull()
    expect(
      within(firstSwatch).queryByRole('button', { name: /shade and tint ramp/ }),
    ).toBeNull()
    expect(firstSwatch.querySelector('input[type="color"]')).toBeNull()
    expect(getEditorTrigger('#FF0000')).toHaveAttribute('aria-haspopup', 'dialog')

    await user.click(getEditorTrigger('#FF0000'))
    const dialog = getEditorDialog()
    expect(dialog).toHaveAttribute('open')
    expect(
      within(dialog).getByText('Color 1 of 3 · Original #FF0000'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText(/Tints lighten toward 50/)).toBeInTheDocument()
    expect(
      within(dialog).getByRole('button', { name: 'Close color editor' }),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('tab', { name: 'RGB' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(within(dialog).getByRole('tab', { name: 'HSV' })).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(within(dialog).getByRole('textbox', { name: 'Hex' })).toHaveValue(
      '#FF0000',
    )
    expect(within(dialog).getByRole('button', { name: 'Apply color' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Reset' })).toBeDisabled()

    const expected = buildRamp('#FF0000')
    const items = within(dialog).getAllByRole('listitem')
    expect(items).toHaveLength(10)
    items.forEach((item, index) => {
      const entry = expected[index]
      expect(within(item).getByText(String(entry.step))).toBeInTheDocument()
      expect(
        within(item).getByRole('button', {
          name: `Select step ${entry.step} color ${entry.hex}`,
        }),
      ).toBeInTheDocument()
      expect(
        within(item).getByRole('button', {
          name: `Copy step ${entry.step} color ${entry.hex}`,
        }),
      ).toBeInTheDocument()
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
    expect(getEditorDialog()).toBeInTheDocument()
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
    expect(getEditorDialog()).toBeInTheDocument()
    expect(getHexes()).toEqual(original)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(paletteBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)

    await user.click(within(dialog).getByRole('button', { name: 'Close color editor' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getEditorTrigger('#FF0000')).toHaveFocus()
  })

  it('reports clipboard failures without closing the dialog or changing the palette', async () => {
    const user = userEvent.setup()
    stubClipboard(async () => {
      throw new Error('denied')
    })
    renderWithPalette()
    const original = getHexes()
    await user.click(getEditorTrigger('#FF0000'))
    const dialog = getEditorDialog()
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
    expect(getEditorDialog()).toBeInTheDocument()
    expect(getHexes()).toEqual(original)
  })

  it('keeps the ramp anchored to the original color, selects steps into the draft, and resets', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const expected = buildRamp('#FF0000')
    await user.click(getEditorTrigger('#FF0000'))
    const dialog = getEditorDialog()
    const target = expected[5]
    const item = within(dialog).getAllByRole('listitem')[5]
    const selectButton = within(item).getByRole('button', {
      name: `Select step 500 color ${target.hex}`,
    })

    expect(selectButton).toHaveAttribute('aria-pressed', 'false')
    await user.click(selectButton)
    expect(selectButton).toHaveAttribute('aria-pressed', 'true')
    expect(item).toHaveClass('is-selected')
    expect(within(dialog).getByRole('textbox', { name: 'Hex' })).toHaveValue(target.hex)
    expect(within(dialog).getByRole('button', { name: 'Apply color' })).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: 'Reset' })).toBeEnabled()

    // Editing another hue does not rebuild the ramp while the dialog is open.
    await user.click(within(dialog).getByRole('tab', { name: 'HSV' }))
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Hue' }), {
      target: { value: '240' },
    })
    expect(within(dialog).getByRole('textbox', { name: 'Hex' })).not.toHaveValue(target.hex)
    within(dialog)
      .getAllByRole('listitem')
      .forEach((listItem, index) => {
        expect(listItem.style.getPropertyValue('--ramp-color')).toBe(expected[index].hex)
      })

    // Selecting the step again replaces the edited draft.
    await user.click(selectButton)
    expect(within(dialog).getByRole('textbox', { name: 'Hex' })).toHaveValue(target.hex)

    await user.click(within(dialog).getByRole('button', { name: 'Reset' }))
    expect(within(dialog).getByRole('textbox', { name: 'Hex' })).toHaveValue('#FF0000')
    expect(within(dialog).getByRole('button', { name: 'Apply color' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Reset' })).toBeDisabled()
    expect(
      within(dialog).getByRole('button', { name: `Select step 500 color ${target.hex}` }),
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('syncs RGB and HSV sliders, number fields, hex input, and tab keyboard navigation', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    await user.click(getEditorTrigger('#FF0000'))
    const dialog = getEditorDialog()

    const redValue = within(dialog).getByRole('spinbutton', { name: 'Red value' })
    const greenValue = within(dialog).getByRole('spinbutton', { name: 'Green value' })
    const blueValue = within(dialog).getByRole('spinbutton', { name: 'Blue value' })
    expect(redValue).toHaveValue(255)
    expect(greenValue).toHaveValue(0)
    expect(blueValue).toHaveValue(0)

    // Slider updates the draft, hex field, preview, and paired field.
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Green' }), {
      target: { value: '128' },
    })
    const hexInput = within(dialog).getByRole('textbox', { name: 'Hex' })
    expect(hexInput).toHaveValue('#FF8000')
    expect(greenValue).toHaveValue(128)

    // Typing a number updates live.
    await user.clear(blueValue)
    await user.type(blueValue, '51')
    expect(blueValue).toHaveValue(51)
    expect(hexInput).toHaveValue('#FF8033')
    expect(within(dialog).getByRole('slider', { name: 'Blue' })).toHaveValue('51')

    // A valid shorthand hex updates the RGB fields and draft; Enter normalizes.
    await user.clear(hexInput)
    await user.type(hexInput, '00f{Enter}')
    expect(hexInput).toHaveValue('#0000FF')
    expect(redValue).toHaveValue(0)
    expect(greenValue).toHaveValue(0)
    expect(blueValue).toHaveValue(255)

    // Tabs use roving focus with arrow/Home/End keys.
    const rgbTab = within(dialog).getByRole('tab', { name: 'RGB' })
    const hsvTab = within(dialog).getByRole('tab', { name: 'HSV' })
    rgbTab.focus()
    await user.keyboard('{ArrowRight}')
    expect(hsvTab).toHaveFocus()
    expect(hsvTab).toHaveAttribute('aria-selected', 'true')
    expect(within(dialog).getByRole('spinbutton', { name: 'Hue value' })).toHaveValue(240)
    expect(
      within(dialog).getByRole('spinbutton', { name: 'Saturation value' }),
    ).toHaveValue(100)
    expect(within(dialog).getByRole('spinbutton', { name: 'Value value' })).toHaveValue(100)

    fireEvent.change(within(dialog).getByRole('slider', { name: 'Hue' }), {
      target: { value: '120' },
    })
    expect(hexInput).toHaveValue('#00FF00')
    await user.keyboard('{ArrowLeft}')
    expect(rgbTab).toHaveFocus()
    expect(rgbTab).toHaveAttribute('aria-selected', 'true')
    expect(within(dialog).getByRole('spinbutton', { name: 'Red value' })).toHaveValue(0)
    expect(within(dialog).getByRole('spinbutton', { name: 'Green value' })).toHaveValue(255)
    expect(within(dialog).getByRole('spinbutton', { name: 'Blue value' })).toHaveValue(0)

    // Hue survives saturation reaching zero; saturation survives value at zero.
    await user.click(hsvTab)
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Saturation' }), {
      target: { value: '0' },
    })
    expect(hexInput).toHaveValue('#FFFFFF')
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Hue' }), {
      target: { value: '240' },
    })
    expect(hexInput).toHaveValue('#FFFFFF')
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Saturation' }), {
      target: { value: '100' },
    })
    expect(hexInput).toHaveValue('#0000FF')

    fireEvent.change(within(dialog).getByRole('slider', { name: 'Value' }), {
      target: { value: '0' },
    })
    expect(hexInput).toHaveValue('#000000')
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Hue' }), {
      target: { value: '120' },
    })
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Value' }), {
      target: { value: '100' },
    })
    expect(hexInput).toHaveValue('#00FF00')

    await user.click(within(dialog).getByRole('button', { name: 'Reset' }))
    expect(hexInput).toHaveValue('#FF0000')
    expect(within(dialog).getByRole('button', { name: 'Apply color' })).toBeDisabled()
  })

  it('clamps number fields on blur, rejects invalid hex and supports keyboard stepping', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    await user.click(getEditorTrigger('#FF0000'))
    const dialog = getEditorDialog()
    const hexInput = within(dialog).getByRole('textbox', { name: 'Hex' })
    const greenValue = within(dialog).getByRole('spinbutton', { name: 'Green value' })

    // Out-of-range input is marked invalid without changing the draft, then
    // clamps on blur.
    fireEvent.change(greenValue, { target: { value: '300' } })
    expect(greenValue).toHaveAttribute('aria-invalid', 'true')
    expect(hexInput).toHaveValue('#FF0000')
    fireEvent.blur(greenValue)
    expect(greenValue).toHaveValue(255)
    expect(greenValue).not.toHaveAttribute('aria-invalid')
    expect(hexInput).toHaveValue('#FFFF00')

    // Arrow keys step values immediately; Home jumps to the minimum.
    greenValue.focus()
    await user.keyboard('{ArrowDown}')
    expect(greenValue).toHaveValue(254)
    expect(hexInput).toHaveValue('#FFFE00')
    await user.keyboard('{Home}')
    expect(greenValue).toHaveValue(0)
    expect(hexInput).toHaveValue('#FF0000')

    // Empty drafts revert on blur.
    fireEvent.change(greenValue, { target: { value: '' } })
    expect(greenValue).toHaveAttribute('aria-invalid', 'true')
    fireEvent.blur(greenValue)
    expect(greenValue).toHaveValue(0)
    expect(greenValue).not.toHaveAttribute('aria-invalid')

    // Invalid hex keeps the last valid draft and shows an inline error until
    // the field blurs/reverts.
    await user.clear(hexInput)
    await user.type(hexInput, 'zzz{Enter}')
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Invalid hex')
    expect(hexInput).toHaveAttribute('aria-invalid', 'true')
    expect(greenValue).toHaveValue(0)
    await user.click(within(dialog).getByRole('tab', { name: 'HSV' }))
    expect(hexInput).toHaveValue('#FF0000')
    expect(within(dialog).queryByRole('alert')).toBeNull()
  })

  it('uses original colors while color vision simulation is active', async () => {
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

    await user.click(getEditorTrigger('#FF0000'))
    const dialog = getEditorDialog()
    expect(
      within(dialog).getByText('Color 1 of 3 · Original #FF0000'),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: 'Hex' })).toHaveValue('#FF0000')
    const expected = buildRamp('#FF0000')[5]
    const items = within(dialog).getAllByRole('listitem')
    expect(items[5].style.getPropertyValue('--ramp-color')).toBe(expected.hex)
    await user.click(
      within(items[5]).getByRole('button', {
        name: `Copy step 500 color ${expected.hex}`,
      }),
    )
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expected.hex))

    await user.click(within(dialog).getByRole('button', { name: 'Close color editor' }))
    expect(getEditorTrigger('#FF0000')).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Color vision: Deuteranopia' })).toBeInTheDocument()
    expect(
      screen.getByRole('complementary', { name: 'Color vision simulation' }),
    ).toBeInTheDocument()
  })

  it('applies a ramp step to the selected swatch only, preserving locks with undo, history, URL, and storage sync', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const original = getHexes()
    await user.click(screen.getByRole('button', { name: 'Lock color #FF0000' }))
    const lockedPaletteBefore = window.localStorage.getItem(STORAGE_KEY)
    const lockedHistoryBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)

    await user.click(getEditorTrigger('#FF0000'))
    const dialog = getEditorDialog()
    expect(within(dialog).getByText('Color 1 of 3 · Original #FF0000 · Locked')).toBeInTheDocument()
    expect(within(dialog).getByText(/keeps it locked/)).toBeInTheDocument()
    const entry = buildRamp('#FF0000')[5]
    await user.click(
      within(dialog).getByRole('button', {
        name: `Select step 500 color ${entry.hex}`,
      }),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Apply color' }))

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
    expect(getEditorTrigger(entry.hex)).toHaveFocus()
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

  it('applies a direct RGB edit with a custom-color toast and disables Apply for no-ops', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    await user.click(getEditorTrigger('#FF0000'))
    const dialog = getEditorDialog()

    fireEvent.change(within(dialog).getByRole('slider', { name: 'Red' }), {
      target: { value: '18' },
    })
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Green' }), {
      target: { value: '52' },
    })
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Blue' }), {
      target: { value: '86' },
    })
    expect(within(dialog).getByRole('textbox', { name: 'Hex' })).toHaveValue('#123456')
    await user.click(within(dialog).getByRole('button', { name: 'Apply color' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getHexes()[0]).toBe('#123456')
    expect(screen.getByText('Applied #123456')).toBeInTheDocument()
    expect(getEditorTrigger('#123456')).toHaveFocus()

    // Reopening on the same color keeps Apply disabled until something changes.
    await user.click(getEditorTrigger('#123456'))
    const reopened = getEditorDialog()
    expect(within(reopened).getByRole('button', { name: 'Apply color' })).toBeDisabled()
    expect(within(reopened).getByRole('button', { name: 'Reset' })).toBeDisabled()
  })

  it('edits the draft color by dragging the map wheel/value dots and syncs all controls', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const original = getHexes()
    await user.click(getEditorTrigger('#FF0000'))
    const dialog = getEditorDialog()

    expect(within(dialog).getByRole('heading', { name: 'Color map', level: 3 })).toBeInTheDocument()
    const map = within(dialog).getByRole('group', { name: /Color map for the current draft color/ })
    const readout = within(dialog).getByLabelText('Current HSV values')
    expect(readout).toHaveTextContent(/H\s*0°\s*S\s*100%\s*V\s*100%/)
    expect(
      within(map).getByRole('button', { name: 'Current color #FF0000 on color wheel — hue 0°, saturation 100%' }),
    ).toBeInTheDocument()
    expect(
      within(map).getByRole('button', { name: 'Current color #FF0000 on value scale — value 100%' }),
    ).toBeInTheDocument()
    mockEditorMapRects(dialog)

    // Drag the wheel dot from red/top to hue 90° at the rim.
    const wheelDot = within(map).getByRole('button', {
      name: 'Current color #FF0000 on color wheel — hue 0°, saturation 100%',
    })
    fireEvent.pointerDown(wheelDot, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 100,
      clientY: 0,
    })
    expect(wheelDot).toHaveClass('is-dragging')
    fireEvent.pointerMove(wheelDot, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 200,
      clientY: 100,
    })
    fireEvent.pointerUp(wheelDot, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 200,
      clientY: 100,
    })
    const afterWheel = hsvToHex(90, 100, 100)
    const hexInput = within(dialog).getByRole('textbox', { name: 'Hex' })
    expect(hexInput).toHaveValue(afterWheel)
    expect(readout).toHaveTextContent(/H\s*90°\s*S\s*100%\s*V\s*100%/)
    expect(
      within(map).getByRole('button', {
        name: `Current color ${afterWheel} on color wheel — hue 90°, saturation 100%`,
      }),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Apply color' })).toBeEnabled()
    expect(original).toEqual(['#FF0000', '#00FF00', '#0000FF'])

    // Existing HSV sliders and numeric fields reflect the map edit.
    await user.click(within(dialog).getByRole('tab', { name: 'HSV' }))
    expect(within(dialog).getByRole('slider', { name: 'Hue' })).toHaveValue('90')
    expect(within(dialog).getByRole('slider', { name: 'Saturation' })).toHaveValue('100')
    expect(within(dialog).getByRole('slider', { name: 'Value' })).toHaveValue('100')

    // Drag the value dot down to 50%.
    const valueDot = within(map).getByRole('button', {
      name: `Current color ${afterWheel} on value scale — value 100%`,
    })
    fireEvent.pointerDown(valueDot, {
      pointerId: 2,
      pointerType: 'mouse',
      button: 0,
      clientX: 30,
      clientY: 10,
    })
    fireEvent.pointerMove(valueDot, {
      pointerId: 2,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 100,
    })
    fireEvent.pointerUp(valueDot, {
      pointerId: 2,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 100,
    })
    const afterValue = hsvToHex(90, 100, 50)
    expect(hexInput).toHaveValue(afterValue)
    expect(within(dialog).getByRole('slider', { name: 'Value' })).toHaveValue('50')
    expect(readout).toHaveTextContent(/H\s*90°\s*S\s*100%\s*V\s*50%/)

    // Dragging to black and releasing remembers hue/saturation for the next drag.
    const valueDotAt50 = within(map).getByRole('button', {
      name: `Current color ${afterValue} on value scale — value 50%`,
    })
    fireEvent.pointerDown(valueDotAt50, {
      pointerId: 3,
      pointerType: 'mouse',
      button: 0,
      clientX: 30,
      clientY: 100,
    })
    fireEvent.pointerMove(valueDotAt50, {
      pointerId: 3,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 400,
    })
    fireEvent.pointerUp(valueDotAt50, {
      pointerId: 3,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 400,
    })
    expect(hexInput).toHaveValue('#000000')
    expect(readout).toHaveTextContent(/H\s*90°\s*S\s*100%\s*V\s*0%/)

    const blackValueDot = within(map).getByRole('button', {
      name: 'Current color #000000 on value scale — value 0%',
    })
    fireEvent.pointerDown(blackValueDot, {
      pointerId: 4,
      pointerType: 'mouse',
      button: 0,
      clientX: 30,
      clientY: 190,
    })
    fireEvent.pointerMove(blackValueDot, {
      pointerId: 4,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 100,
    })
    fireEvent.pointerUp(blackValueDot, {
      pointerId: 4,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 100,
    })
    expect(hexInput).toHaveValue(afterValue)

    // Reset restores the original color and disables Apply.
    await user.click(within(dialog).getByRole('button', { name: 'Reset' }))
    expect(hexInput).toHaveValue('#FF0000')
    expect(readout).toHaveTextContent(/H\s*0°\s*S\s*100%\s*V\s*100%/)
    expect(within(dialog).getByRole('button', { name: 'Apply color' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Reset' })).toBeDisabled()
    expect(getHexes()).toEqual(original)
  })

  it('supports surface dragging, keyboard editing, and applying from the color map', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    await user.click(getEditorTrigger('#FF0000'))
    const dialog = getEditorDialog()
    const map = within(dialog).getByRole('group', { name: /Color map for the current draft color/ })
    const hexInput = within(dialog).getByRole('textbox', { name: 'Hex' })
    const readout = within(dialog).getByLabelText('Current HSV values')
    mockEditorMapRects(dialog)

    // Clicking the wheel surface in the editor moves the single color directly.
    const wheel = dialog.querySelector('.insights-wheel') as HTMLElement
    fireEvent.pointerDown(wheel, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 200,
      clientY: 100,
    })
    fireEvent.pointerUp(wheel, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 200,
      clientY: 100,
    })
    expect(hexInput).toHaveValue(hsvToHex(90, 100, 100))

    // Clicking the value scale surface sets value 50% while preserving hue/saturation.
    const valuePlot = dialog.querySelector('.insights-value-scale__plot') as HTMLElement
    fireEvent.pointerDown(valuePlot, {
      pointerId: 2,
      pointerType: 'mouse',
      button: 0,
      clientX: 30,
      clientY: 100,
    })
    fireEvent.pointerUp(valuePlot, {
      pointerId: 2,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 100,
    })
    const baseHex = hsvToHex(90, 100, 50)
    expect(hexInput).toHaveValue(baseHex)

    // Keyboard arrows adjust the focused markers without losing focus.
    const wheelDot = within(map).getByRole('button', {
      name: `Current color ${baseHex} on color wheel — hue 90°, saturation 100%`,
    })
    const afterHue = hsvToHex(95, 100, 50)
    wheelDot.focus()
    fireEvent.keyDown(wheelDot, { key: 'ArrowRight' })
    expect(wheelDot).toHaveFocus()
    expect(hexInput).toHaveValue(afterHue)

    const valueDot = within(map).getByRole('button', {
      name: `Current color ${afterHue} on value scale — value 50%`,
    })
    const afterValue = hsvToHex(95, 100, 45)
    valueDot.focus()
    fireEvent.keyDown(valueDot, { key: 'ArrowDown' })
    expect(valueDot).toHaveFocus()
    expect(hexInput).toHaveValue(afterValue)
    expect(readout).toHaveTextContent(/H\s*95°\s*S\s*100%\s*V\s*45%/)

    await user.click(within(dialog).getByRole('button', { name: 'Apply color' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getHexes()[0]).toBe(afterValue)
    expect(screen.getByText(`Applied ${afterValue}`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()[0]).toBe('#FF0000')
  })

  it('closes via close, Cancel, Escape/cancel, and backdrop click without changes and pauses shortcuts', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const original = getHexes()
    const storageBefore = window.localStorage.getItem(STORAGE_KEY)
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    const searchBefore = window.location.search

    await user.click(getEditorTrigger('#FF0000'))
    expect(getEditorDialog()).toBeInTheDocument()

    // Palette shortcuts are ignored while the modal color editor is open.
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' })
    fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true })
    expect(getHexes()).toEqual(original)
    expect(getEditorDialog()).toBeInTheDocument()

    await user.click(
      within(getEditorDialog()).getByRole('button', { name: 'Close color editor' }),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getEditorTrigger('#FF0000')).toHaveFocus()

    // Cancel discards a pending draft edit.
    await user.click(getEditorTrigger('#FF0000'))
    fireEvent.change(within(getEditorDialog()).getByRole('slider', { name: 'Red' }), {
      target: { value: '0' },
    })
    await user.click(within(getEditorDialog()).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getEditorTrigger('#FF0000')).toHaveFocus()

    await user.click(getEditorTrigger('#FF0000'))
    fireEvent(
      getEditorDialog(),
      new Event('cancel', { bubbles: false, cancelable: true }),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getEditorTrigger('#FF0000')).toHaveFocus()

    await user.click(getEditorTrigger('#FF0000'))
    fireEvent.click(getEditorDialog())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getEditorTrigger('#FF0000')).toHaveFocus()

    expect(getHexes()).toEqual(original)
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('generates on Space after closing the color editor instead of reopening it', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const original = getHexes()
    const trigger = getEditorTrigger('#FF0000')

    await user.click(trigger)
    await user.click(within(getEditorDialog()).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger).toHaveFocus()

    await user.keyboard(' ')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger).not.toHaveFocus()
    const generated = getHexes()
    expect(generated).not.toEqual(original)

    // The trigger still opens the editor normally when focused later.
    getEditorTrigger(generated[0]).focus()
    await user.keyboard(' ')
    expect(getEditorDialog()).toBeInTheDocument()
  })
})
