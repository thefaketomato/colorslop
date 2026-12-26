import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { ADJUSTMENTS_SIDEBAR_ID } from './components/PaletteAdjustments'
import { HISTORY_STORAGE_KEY, STORAGE_KEY } from './config'
import { hexToRgb, hsvToHex, rgbToHsv, type Hsv } from './lib/color'
import { roundHsv } from './lib/colorMap'
import {
  ZERO_ADJUSTMENTS,
  adjustColor,
  adjustPalette,
  type AdjustmentOffsets,
} from './lib/adjustments'
import { computeSidebarWidth } from './lib/layout'

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF']
const HEX_BUTTON = /^Edit color #[0-9A-F]{6}$/

function setUrlPalette(colors: string[], extra = ''): void {
  const token = colors.map((hex) => hex.slice(1)).join('-')
  window.history.replaceState(null, '', `/?palette=${token}${extra}`)
}

function renderWithPalette(count: number, extra = ''): string[] {
  const colors = BASE_PALETTE.slice(0, count)
  setUrlPalette(colors, extra)
  render(<App />)
  return colors
}

function getHexes(): string[] {
  return screen.getAllByRole('button', { name: HEX_BUTTON }).map((button) => button.textContent ?? '')
}

function getUrlParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name)
}

function getAdjustmentsPanel(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Palette adjustments' })
}

function getAdjustmentsTrigger(): HTMLElement {
  return screen.getByRole('button', { name: 'Palette adjustments' })
}

function offsets(patch: Partial<AdjustmentOffsets>): AdjustmentOffsets {
  return { ...ZERO_ADJUSTMENTS, ...patch }
}

function setViewportWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width })
  fireEvent(window, new Event('resize'))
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

function mockMapRects(panel: HTMLElement): void {
  const wheel = panel.querySelector('.insights-wheel') as HTMLElement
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
  const valuePlot = panel.querySelector('.insights-value-scale__plot') as HTMLElement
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

function mapLegendItems(panel: HTMLElement): HTMLElement[] {
  return within(within(panel).getByRole('list', { name: 'Palette color map values' })).getAllByRole(
    'listitem',
  )
}

function steppedHsvHex(hex: string, patch: (hsv: Hsv) => Hsv): string {
  const next = roundHsv(patch(rgbToHsv(hexToRgb(hex))))
  return hsvToHex(next.h, next.s, next.v)
}

describe('palette adjustments sidebar', () => {
  it('opens as an accessible panel, previews live without syncing, and commits one undo entry on Apply', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    const storageBefore = window.localStorage.getItem(STORAGE_KEY)
    const searchBefore = window.location.search
    const app = document.querySelector('.app') as HTMLElement

    const trigger = getAdjustmentsTrigger()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).not.toHaveAttribute('aria-controls')
    expect(screen.queryByRole('complementary', { name: 'Palette adjustments' })).toBeNull()

    await user.click(trigger)
    const panel = getAdjustmentsPanel()
    expect(panel.tagName).toBe('ASIDE')
    expect(panel.id).toBe(ADJUSTMENTS_SIDEBAR_ID)
    expect(panel).toHaveClass('insights-sidebar', 'adjustments-sidebar')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveAttribute('aria-controls', ADJUSTMENTS_SIDEBAR_ID)
    expect(panel).toHaveFocus()
    expect(app).toHaveClass('app--adjustments-open')
    expect(screen.queryByRole('complementary', { name: 'Palette insights' })).toBeNull()
    expect(within(panel).getByRole('heading', { name: 'Palette adjustments' })).toBeInTheDocument()
    expect(within(panel).getByText('3 of 3 colors adjustable')).toBeInTheDocument()
    expect(
      within(panel).getByText(/changes are not saved to the URL or local storage until you apply/i),
    ).toBeInTheDocument()

    const hueHint = within(panel).getByText(
      /Rotates hue in OKLCH at constant OKLCH lightness and chroma/,
    )
    expect(hueHint).toHaveTextContent(/HSV saturation\/value can shift with hue/)
    expect(hueHint).toHaveTextContent(/±180° wraps/)

    const hue = within(panel).getByRole('slider', { name: 'Hue' })
    const saturation = within(panel).getByRole('slider', { name: 'Saturation' })
    const brightness = within(panel).getByRole('slider', { name: 'Brightness' })
    const temperature = within(panel).getByRole('slider', { name: 'Temperature' })
    expect(hue).toHaveAttribute('min', '-180')
    expect(hue).toHaveAttribute('max', '180')
    expect(saturation).toHaveAttribute('min', '-100')
    expect(brightness).toHaveAttribute('max', '100')
    expect(temperature).toHaveAttribute('min', '-100')
    expect(hue).toHaveValue('0')
    expect(hue).toHaveAccessibleDescription(/Rotates hue in OKLCH at constant OKLCH lightness and chroma/)
    expect(hue).toHaveAttribute('title', hueHint.textContent)
    const hueValue = within(panel).getByRole('spinbutton', { name: 'Hue value' })
    expect(hueValue).toHaveValue(0)
    expect(within(panel).getByRole('button', { name: 'Reset' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Apply' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Cancel' })).toBeEnabled()

    // Live preview only: palette changes, but URL/storage/undo do not.
    fireEvent.change(hue, { target: { value: '60' } })
    expect(hue).toHaveValue('60')
    expect(hueValue).toHaveValue(60)
    const previewOne = getHexes()
    expect(previewOne).toEqual(adjustPalette(original, offsets({ hue: 60 })))
    expect(previewOne).not.toEqual(original)
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    fireEvent.change(saturation, { target: { value: '-100' } })
    expect(getHexes()).toEqual(adjustPalette(original, offsets({ hue: 60, saturation: -100 })))
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    // Reset restores the pre-adjustment palette without history or closing.
    await user.click(within(panel).getByRole('button', { name: 'Reset' }))
    expect(within(panel).getByRole('slider', { name: 'Hue' })).toHaveValue('0')
    expect(within(panel).getByRole('slider', { name: 'Saturation' })).toHaveValue('0')
    expect(getHexes()).toEqual(original)
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Reset' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Apply' })).toBeDisabled()
    expect(getAdjustmentsPanel()).toBeInTheDocument()

    // Multiple slider changes in one session commit as a single undo entry.
    fireEvent.change(hue, { target: { value: '45' } })
    fireEvent.change(saturation, { target: { value: '25' } })
    fireEvent.change(brightness, { target: { value: '10' } })
    fireEvent.change(temperature, { target: { value: '30' } })
    const sessionOffsets = offsets({ hue: 45, saturation: 25, brightness: 10, temperature: 30 })
    const expected = adjustPalette(original, sessionOffsets)
    expect(getHexes()).toEqual(expected)
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)

    await user.click(within(panel).getByRole('button', { name: 'Apply' }))
    expect(getHexes()).toEqual(expected)
    expect(getUrlParam('palette')).toBe(expected.map((hex) => hex.slice(1)).join('-'))
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}').colors).toEqual(expected)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()
    // The side panel stays open with sliders reset for the next session.
    expect(getAdjustmentsPanel()).toBeInTheDocument()
    expect(within(panel).getByRole('slider', { name: 'Hue' })).toHaveValue('0')
    expect(within(panel).getByRole('button', { name: 'Apply' })).toBeDisabled()
    expect(panel).toHaveFocus()

    // One undo removes the whole session and restores colors/URL/storage.
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    expect(getUrlParam('palette')).toBe(original.map((hex) => hex.slice(1)).join('-'))
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}').colors).toEqual(original)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(getAdjustmentsPanel()).toBeInTheDocument()
  })

  it('shows the editable color map above the controls and drags wheel/value dots', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    const storageBefore = window.localStorage.getItem(STORAGE_KEY)
    const searchBefore = window.location.search
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)

    await user.click(getAdjustmentsTrigger())
    const panel = getAdjustmentsPanel()
    const mapHeading = within(panel).getByRole('heading', { name: 'Color map', level: 3 })
    const hueSlider = within(panel).getByRole('slider', { name: 'Hue' })
    expect(mapHeading.compareDocumentPosition(hueSlider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(
      within(panel).getByText(/Dragged colors stay fixed while sliders move the rest/),
    ).toBeInTheDocument()

    const map = within(panel).getByRole('group', { name: /Palette color map/ })
    expect(within(map).getAllByRole('button')).toHaveLength(6)
    const wheelOne = within(map).getByRole('button', {
      name: /Color 1 #FF0000 on color wheel — hue 0°, saturation 100%/,
    })
    const valueOne = within(map).getByRole('button', {
      name: /Color 1 #FF0000 on value scale — value 100%/,
    })
    expect(within(map).getByRole('button', { name: /Color 2 #00FF00 on color wheel — hue 120°/ })).toBeInTheDocument()
    expect(mapLegendItems(panel)[0]).toHaveTextContent('H 0° S 100% V 100%')

    mockMapRects(panel)

    // Drag red around the wheel to hue 90° at full saturation/value.
    fireEvent.pointerDown(wheelOne, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 100,
      clientY: 0,
    })
    expect(wheelOne).toHaveClass('is-dragging')
    fireEvent.pointerMove(wheelOne, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 200,
      clientY: 100,
    })
    fireEvent.pointerUp(wheelOne, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 200,
      clientY: 100,
    })
    const afterWheel = hsvToHex(90, 100, 100)
    expect(getHexes()).toEqual([afterWheel, original[1], original[2]])
    expect(within(map).getByRole('button', { name: /Color 1 #80FF00 on color wheel — hue 90°, saturation 100%/ })).toBeInTheDocument()
    expect(within(map).getByRole('button', { name: /Color 1 #80FF00 on value scale — value 100%/ })).toBeInTheDocument()
    expect(mapLegendItems(panel)[0]).toHaveTextContent('Edited')
    expect(mapLegendItems(panel)[0]).toHaveTextContent('H 90° S 100% V 100%')

    // Draft only: palette URL/storage/history and undo remain untouched.
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Apply' })).toBeEnabled()
    expect(within(panel).getByRole('button', { name: 'Reset' })).toBeEnabled()

    // Drag the value dot down by 90px of the 180px usable track: 100% → 50%.
    const valueOneAt50 = within(map).getByRole('button', {
      name: /Color 1 #80FF00 on value scale — value 100%/,
    })
    fireEvent.pointerDown(valueOneAt50, {
      pointerId: 2,
      pointerType: 'mouse',
      button: 0,
      clientX: 30,
      clientY: 10,
    })
    fireEvent.pointerMove(valueOneAt50, {
      pointerId: 2,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 100,
    })
    fireEvent.pointerUp(valueOneAt50, {
      pointerId: 2,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 100,
    })
    const afterValue = hsvToHex(90, 100, 50)
    expect(getHexes()).toEqual([afterValue, original[1], original[2]])
    expect(within(map).getByRole('button', { name: new RegExp(`Color 1 ${afterValue} on color wheel — hue 90°, saturation 100%`) })).toBeInTheDocument()

    // Dragging through black mid-drag preserves hue/saturation when dragging back.
    const valueAt50 = within(map).getByRole('button', {
      name: new RegExp(`Color 1 ${afterValue} on value scale — value 50%`),
    })
    fireEvent.pointerDown(valueAt50, {
      pointerId: 3,
      pointerType: 'mouse',
      button: 0,
      clientX: 30,
      clientY: 100,
    })
    fireEvent.pointerMove(valueAt50, {
      pointerId: 3,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 400,
    })
    expect(getHexes()[0]).toBe('#000000')
    fireEvent.pointerMove(valueAt50, {
      pointerId: 3,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 100,
    })
    expect(getHexes()[0]).toBe(afterValue)
    fireEvent.pointerUp(valueAt50, {
      pointerId: 3,
      pointerType: 'mouse',
      clientX: 30,
      clientY: 100,
    })

    // Reset clears the individual override.
    await user.click(within(panel).getByRole('button', { name: 'Reset' }))
    expect(getHexes()).toEqual(original)
    expect(within(panel).getByRole('button', { name: 'Reset' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Apply' })).toBeDisabled()
    expect(mapLegendItems(panel)[0]).not.toHaveTextContent('Edited')
    expect(valueOne).toHaveAccessibleName(/Color 1 #FF0000 on value scale — value 100%/)
  })

  it('pins dragged colors against sliders and applies a combined draft with locked swatches', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(4)
    await user.click(screen.getByRole('button', { name: 'Lock color #00FF00' }))
    await user.click(getAdjustmentsTrigger())
    const panel = getAdjustmentsPanel()
    mockMapRects(panel)

    const map = within(panel).getByRole('group', { name: /Palette color map/ })
    // Locked swatch: no interactive dots, but shown and tagged in the legend.
    expect(within(map).queryByRole('button', { name: /Color 2 #00FF00/ })).toBeNull()
    expect(within(map).getAllByRole('button')).toHaveLength(6)
    expect(mapLegendItems(panel)[1]).toHaveTextContent('Locked')

    // Drag color 1 to hue 90° (red → #80FF00 at full sat/value).
    const wheelOne = within(map).getByRole('button', {
      name: /Color 1 #FF0000 on color wheel — hue 0°, saturation 100%/,
    })
    fireEvent.pointerDown(wheelOne, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 100,
      clientY: 0,
    })
    fireEvent.pointerMove(wheelOne, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 200,
      clientY: 100,
    })
    fireEvent.pointerUp(wheelOne, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 200,
      clientY: 100,
    })
    const pinnedColor = hsvToHex(90, 100, 100)

    // Moving global Hue now changes only the unpinned unlocked colors.
    fireEvent.change(within(panel).getByRole('slider', { name: 'Hue' }), {
      target: { value: '60' },
    })
    const expected = [
      pinnedColor,
      original[1],
      adjustColor(original[2], offsets({ hue: 60 })),
      adjustColor(original[3], offsets({ hue: 60 })),
    ]
    expect(getHexes()).toEqual(expected)
    expect(mapLegendItems(panel)[0]).toHaveTextContent('Edited')
    expect(mapLegendItems(panel)[1]).toHaveTextContent('Locked')
    expect(
      within(map).getByRole('button', { name: new RegExp(`Color 1 ${pinnedColor} on color wheel — hue 90°, saturation 100%`) }),
    ).toBeInTheDocument()
    expect(
      within(map).getByRole('button', { name: /Color 3 .* on color wheel/ }).getAttribute('aria-label'),
    ).not.toBe('Color 3 #0000FF on color wheel — hue 240°, saturation 100%')

    // Keyboard arrows edit a focused marker and keep focus through re-renders.
    const valueThree = within(map).getByRole('button', { name: /Color 3 .* on value scale/ })
    const beforeThree = getHexes()[2]
    const beforeThreeHsv = rgbToHsv(hexToRgb(beforeThree))
    const expectedThreeHsv = roundHsv({ ...beforeThreeHsv, v: beforeThreeHsv.v - 5 })
    const expectedThree = hsvToHex(expectedThreeHsv.h, expectedThreeHsv.s, expectedThreeHsv.v)
    valueThree.focus()
    fireEvent.keyDown(valueThree, { key: 'ArrowDown' })
    expect(valueThree).toHaveFocus()
    expect(getHexes()[2]).toBe(expectedThree)
    expect(
      within(map).getByRole('button', {
        name: new RegExp(`Color 3 ${expectedThree} on value scale — value ${expectedThreeHsv.v}%`),
      }),
    ).toBe(valueThree)

    // Apply commits the pinned color + slider result + untouched locked swatch together.
    const beforeApply = getHexes()
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    await user.click(within(panel).getByRole('button', { name: 'Apply' }))
    expect(getHexes()).toEqual(beforeApply)
    expect(screen.getByText('Adjustments applied')).toBeInTheDocument()
    expect(getAdjustmentsPanel()).toBeInTheDocument()
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).not.toBe(historyBefore)
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}').locked).toEqual([
      false,
      true,
      false,
      false,
    ])

    // One undo reverts the whole adjustment session but keeps the lock.
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Unlock color #00FF00' })).toBeInTheDocument()
  })

  it('stacks overlapping colors at exact wheel coordinates and raises a selected legend color', async () => {
    const user = userEvent.setup()
    setUrlPalette(['#808080', '#999999', '#AAAAAA'])
    render(<App />)
    await user.click(getAdjustmentsTrigger())
    const panel = getAdjustmentsPanel()
    const map = within(panel).getByRole('group', { name: /Palette color map/ })
    const wheelButtons = within(map).getAllByRole('button', { name: /on color wheel/ })
    const valueButtons = within(map).getAllByRole('button', { name: /on value scale/ })
    expect(wheelButtons).toHaveLength(3)
    expect(valueButtons).toHaveLength(3)
    for (const button of wheelButtons) {
      expect(button.style.left).toBe('50%')
      expect(button.style.top).toBe('50%')
    }
    // Value heights remain exact (each gray has a distinct value).
    expect(parseFloat(valueButtons[0].style.top)).toBeCloseTo(49.82, 1)
    expect(parseFloat(valueButtons[1].style.top)).toBeCloseTo(41, 1)
    expect(parseFloat(valueButtons[2].style.top)).toBeCloseTo(35, 1)

    const legend = within(panel).getByRole('list', { name: 'Palette color map values' })
    const legendButtons = within(legend).getAllByRole('button')
    expect(legendButtons).toHaveLength(3)
    expect(legendButtons[0]).toHaveAttribute('aria-pressed', 'false')

    await user.click(legendButtons[1])
    expect(legendButtons[1]).toHaveAttribute('aria-pressed', 'true')
    expect(legendButtons[1].closest('li')).toHaveClass('is-selected')
    expect(wheelButtons[1]).toHaveClass('is-selected')
    expect(valueButtons[1]).toHaveClass('is-selected')
    expect(wheelButtons[0]).not.toHaveClass('is-selected')

    fireEvent.focus(wheelButtons[2])
    expect(wheelButtons[2]).toHaveClass('is-selected')
    expect(valueButtons[2]).toHaveClass('is-selected')
    expect(legendButtons[2]).toHaveAttribute('aria-pressed', 'true')
    expect(legendButtons[1]).toHaveAttribute('aria-pressed', 'false')
  })

  it('supports keyboard hue/saturation/value editing on map dots', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    await user.click(getAdjustmentsTrigger())
    const panel = getAdjustmentsPanel()
    const map = within(panel).getByRole('group', { name: /Palette color map/ })

    const wheelTwo = within(map).getByRole('button', {
      name: /Color 2 #00FF00 on color wheel — hue 120°, saturation 100%/,
    })
    wheelTwo.focus()
    const afterHue = steppedHsvHex('#00FF00', (hsv) => ({ ...hsv, h: hsv.h + 5 }))
    fireEvent.keyDown(wheelTwo, { key: 'ArrowRight' })
    expect(wheelTwo).toHaveFocus()
    expect(getHexes()[1]).toBe(afterHue)
    const afterSaturation = steppedHsvHex(afterHue, (hsv) => ({ ...hsv, s: hsv.s - 15 }))
    fireEvent.keyDown(wheelTwo, { key: 'ArrowDown', shiftKey: true })
    expect(getHexes()[1]).toBe(afterSaturation)

    const valueTwo = within(map).getByRole('button', { name: /Color 2 .* on value scale — value 100%/ })
    valueTwo.focus()
    const afterValueStep = steppedHsvHex(afterSaturation, (hsv) => ({ ...hsv, v: hsv.v - 5 }))
    fireEvent.keyDown(valueTwo, { key: 'ArrowDown' })
    expect(getHexes()[1]).toBe(afterValueStep)
    expect(valueTwo).toHaveFocus()

    // Home jumps to 0 (black), which drops hue/saturation from the hex draft.
    fireEvent.keyDown(valueTwo, { key: 'Home' })
    expect(getHexes()[1]).toBe('#000000')
    expect(valueTwo).toHaveFocus()
    // From black, End reaches white because the neutral draft has no hue/sat memory.
    fireEvent.keyDown(valueTwo, { key: 'End' })
    expect(getHexes()[1]).toBe('#FFFFFF')

    // Cancel discards all edits without touching committed palette state.
    await user.click(within(panel).getByRole('button', { name: 'Cancel' }))
    expect(getHexes()).toEqual(original)
  })

  it('supports keyboard arrow/Home/End adjustment, Cancel, close, and Escape without history', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    const storageBefore = window.localStorage.getItem(STORAGE_KEY)
    const searchBefore = window.location.search

    await user.click(getAdjustmentsTrigger())
    let panel = getAdjustmentsPanel()
    const hue = within(panel).getByRole('slider', { name: 'Hue' })
    hue.focus()
    await user.keyboard('{ArrowRight}')
    expect(hue).toHaveValue('1')
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(hue).toHaveValue('3')
    await user.keyboard('{ArrowLeft}')
    expect(hue).toHaveValue('2')
    await user.keyboard('{End}')
    expect(hue).toHaveValue('180')
    expect(within(panel).getByRole('spinbutton', { name: 'Hue value' })).toHaveValue(180)
    await user.keyboard('{Home}')
    expect(hue).toHaveValue('-180')
    expect(within(panel).getByRole('spinbutton', { name: 'Hue value' })).toHaveValue(-180)
    await user.keyboard('{ArrowRight}')
    expect(hue).toHaveValue('-179')
    expect(getHexes()).toEqual(adjustPalette(original, offsets({ hue: -179 })))

    // Explicit Cancel discards the preview, closes, and returns focus.
    await user.click(within(panel).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('complementary', { name: 'Palette adjustments' })).toBeNull()
    expect(getAdjustmentsTrigger()).toHaveFocus()
    expect(getHexes()).toEqual(original)
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    // Close button and Escape cancel pending previews too.
    await user.click(getAdjustmentsTrigger())
    panel = getAdjustmentsPanel()
    fireEvent.change(within(panel).getByRole('slider', { name: 'Brightness' }), {
      target: { value: '25' },
    })
    expect(getHexes()).not.toEqual(original)
    await user.click(within(panel).getByRole('button', { name: 'Close palette adjustments' }))
    expect(screen.queryByRole('complementary', { name: 'Palette adjustments' })).toBeNull()
    expect(getAdjustmentsTrigger()).toHaveFocus()
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    await user.click(getAdjustmentsTrigger())
    panel = getAdjustmentsPanel()
    fireEvent.change(within(panel).getByRole('slider', { name: 'Temperature' }), {
      target: { value: '40' },
    })
    expect(getHexes()).not.toEqual(original)
    const temperature = within(panel).getByRole('slider', { name: 'Temperature' })
    temperature.focus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('complementary', { name: 'Palette adjustments' })).toBeNull()
    expect(getAdjustmentsTrigger()).toHaveFocus()
    expect(getHexes()).toEqual(original)
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('applies only to unlocked swatches and disables controls with a hint when all are locked', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(4)

    await user.click(screen.getByRole('button', { name: 'Lock color #00FF00' }))
    await user.click(getAdjustmentsTrigger())
    let panel = getAdjustmentsPanel()
    expect(within(panel).getByText(/1 locked color stays unchanged/)).toBeInTheDocument()
    fireEvent.change(within(panel).getByRole('slider', { name: 'Hue' }), {
      target: { value: '90' },
    })
    const expected = [
      adjustColor(original[0], offsets({ hue: 90 })),
      original[1],
      adjustColor(original[2], offsets({ hue: 90 })),
      adjustColor(original[3], offsets({ hue: 90 })),
    ]
    expect(getHexes()).toEqual(expected)
    expect(
      screen.getByRole('group', { name: `Color 2 of 4: #00FF00, locked, harmony anchor` }),
    ).toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Apply' }))
    expect(getHexes()).toEqual(expected)
    expect(screen.getByRole('button', { name: 'Unlock color #00FF00' })).toBeInTheDocument()
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}').locked).toEqual([
      false,
      true,
      false,
      false,
    ])

    // Undo the adjustment session; the lock remains as user intent.
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Unlock color #00FF00' })).toBeInTheDocument()

    // Locking another color while a preview is pending resets the preview
    // instead of double-applying transforms.
    fireEvent.change(within(panel).getByRole('slider', { name: 'Hue' }), {
      target: { value: '30' },
    })
    expect(getHexes()).not.toEqual(original)
    await user.click(screen.getAllByRole('button', { name: /^Lock color / })[0])
    expect(within(panel).getByRole('slider', { name: 'Hue' })).toHaveValue('0')
    expect(getHexes()).toEqual(original)
    expect(within(panel).getByText(/2 locked colors stay unchanged/)).toBeInTheDocument()

    // Lock the remaining colors: controls disable with the unlock hint.
    await user.click(screen.getByRole('button', { name: 'Lock color #0000FF' }))
    await user.click(screen.getByRole('button', { name: 'Lock color #FFFF00' }))
    expect(within(panel).getByText(/All colors are locked\. Unlock a color/)).toBeInTheDocument()
    for (const name of ['Hue', 'Saturation', 'Brightness', 'Temperature']) {
      expect(within(panel).getByRole('slider', { name })).toBeDisabled()
      expect(within(panel).getByRole('spinbutton', { name: `${name} value` })).toBeDisabled()
    }
    expect(within(panel).getByRole('button', { name: 'Reset' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Apply' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Cancel' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    await user.click(within(panel).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('complementary', { name: 'Palette adjustments' })).toBeNull()
    expect(getHexes()).toEqual(original)
  })

  it('accepts exact typed numeric values with clamping, blur reset, arrows, slider sync, and Reset/Apply sync', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    const storageBefore = window.localStorage.getItem(STORAGE_KEY)
    const searchBefore = window.location.search

    await user.click(getAdjustmentsTrigger())
    const panel = getAdjustmentsPanel()
    const hueSlider = within(panel).getByRole('slider', { name: 'Hue' })
    const saturationSlider = within(panel).getByRole('slider', { name: 'Saturation' })
    const brightnessSlider = within(panel).getByRole('slider', { name: 'Brightness' })
    const temperatureSlider = within(panel).getByRole('slider', { name: 'Temperature' })
    const hueValue = within(panel).getByRole('spinbutton', { name: 'Hue value' })
    const saturationValue = within(panel).getByRole('spinbutton', { name: 'Saturation value' })
    const brightnessValue = within(panel).getByRole('spinbutton', { name: 'Brightness value' })
    const temperatureValue = within(panel).getByRole('spinbutton', { name: 'Temperature value' })

    expect(hueValue).toHaveAttribute('type', 'number')
    expect(hueValue).toHaveAttribute('min', '-180')
    expect(hueValue).toHaveAttribute('max', '180')
    expect(hueValue).toHaveAttribute('step', '1')
    expect(saturationValue).toHaveAttribute('min', '-100')
    expect(temperatureValue).toHaveAttribute('max', '100')

    // Typing does not apply until Enter: slider/palette stay put while editing.
    hueValue.focus()
    await user.clear(hueValue)
    await user.type(hueValue, '45')
    expect(hueValue).toHaveValue(45)
    expect(hueSlider).toHaveValue('0')
    expect(getHexes()).toEqual(original)
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(within(panel).getByRole('button', { name: 'Apply' })).toBeDisabled()

    await user.keyboard('{Enter}')
    expect(hueValue).toHaveValue(45)
    expect(hueSlider).toHaveValue('45')
    expect(hueValue).toHaveFocus()
    expect(getHexes()).toEqual(adjustPalette(original, offsets({ hue: 45 })))
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)

    // Negative typed values work and still wait for Enter.
    temperatureValue.focus()
    await user.clear(temperatureValue)
    await user.type(temperatureValue, '-40')
    expect(temperatureValue).toHaveValue(-40)
    expect(temperatureSlider).toHaveValue('0')
    expect(getHexes()).toEqual(adjustPalette(original, offsets({ hue: 45 })))
    await user.keyboard('{Enter}')
    expect(temperatureValue).toHaveValue(-40)
    expect(temperatureSlider).toHaveValue('-40')
    expect(getHexes()).toEqual(adjustPalette(original, offsets({ hue: 45, temperature: -40 })))

    // Out-of-range entries stay as typed until Enter, then clamp.
    brightnessValue.focus()
    await user.clear(brightnessValue)
    await user.type(brightnessValue, '999')
    expect(brightnessValue).toHaveValue(999)
    expect(brightnessSlider).toHaveValue('0')
    expect(getHexes()).toEqual(adjustPalette(original, offsets({ hue: 45, temperature: -40 })))
    await user.keyboard('{Enter}')
    expect(brightnessValue).toHaveValue(100)
    expect(brightnessSlider).toHaveValue('100')
    expect(getHexes()).toEqual(
      adjustPalette(original, offsets({ hue: 45, temperature: -40, brightness: 100 })),
    )

    // Uncommitted drafts revert on blur or empty Enter without applying.
    await user.clear(temperatureValue)
    await user.type(temperatureValue, '99')
    expect(temperatureValue).toHaveValue(99)
    expect(temperatureSlider).toHaveValue('-40')
    fireEvent.blur(temperatureValue)
    expect(temperatureValue).toHaveValue(-40)
    expect(temperatureSlider).toHaveValue('-40')
    await user.clear(temperatureValue)
    await user.keyboard('{Enter}')
    expect(temperatureValue).toHaveValue(-40)
    expect(temperatureSlider).toHaveValue('-40')

    // Spinbutton arrow/Home/End keys move the value and slider together.
    temperatureValue.focus()
    await user.keyboard('{ArrowUp}')
    expect(temperatureValue).toHaveValue(-39)
    expect(temperatureSlider).toHaveValue('-39')
    await user.keyboard('{End}')
    expect(temperatureValue).toHaveValue(100)
    expect(temperatureSlider).toHaveValue('100')
    await user.keyboard('{Home}')
    expect(temperatureValue).toHaveValue(-100)
    expect(temperatureSlider).toHaveValue('-100')

    // Dragging the range slider keeps the numeric field in sync.
    fireEvent.change(saturationSlider, { target: { value: '-100' } })
    expect(saturationValue).toHaveValue(-100)
    expect(saturationSlider).toHaveValue('-100')

    // Reset and Apply both re-sync numeric inputs to zero.
    await user.click(within(panel).getByRole('button', { name: 'Reset' }))
    for (const input of [hueValue, saturationValue, brightnessValue, temperatureValue]) {
      expect(input).toHaveValue(0)
    }
    expect(getHexes()).toEqual(original)

    await user.clear(hueValue)
    await user.type(hueValue, '30')
    expect(getHexes()).toEqual(original)
    await user.keyboard('{Enter}')
    const expected = adjustPalette(original, offsets({ hue: 30 }))
    expect(getHexes()).toEqual(expected)
    await user.click(within(panel).getByRole('button', { name: 'Apply' }))
    expect(hueValue).toHaveValue(0)
    expect(hueSlider).toHaveValue('0')
    expect(getHexes()).toEqual(expected)
    expect(getUrlParam('palette')).toBe(expected.map((hex) => hex.slice(1)).join('-'))
  })

  it('docks as the single right sidebar like insights and cancels previews when switching panels', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    const storageBefore = window.localStorage.getItem(STORAGE_KEY)
    const searchBefore = window.location.search
    const app = document.querySelector('.app') as HTMLElement
    expect(app.style.getPropertyValue('--sidebar-width')).toBe(`${computeSidebarWidth(1024)}px`)

    await user.click(getAdjustmentsTrigger())
    const panel = getAdjustmentsPanel()
    expect(panel.parentElement).toBe(app)
    expect(panel.previousElementSibling).toBe(document.querySelector('.stage'))
    expect(app).toHaveClass('app--adjustments-open')
    expect(app).not.toHaveClass('app--insights-open')

    fireEvent.change(within(panel).getByRole('slider', { name: 'Hue' }), {
      target: { value: '60' },
    })
    expect(getHexes()).not.toEqual(original)

    // Opening insights switches the single right sidebar and cancels preview.
    await user.click(screen.getByRole('button', { name: 'Palette insights' }))
    expect(screen.queryByRole('complementary', { name: 'Palette adjustments' })).toBeNull()
    expect(screen.getByRole('complementary', { name: 'Palette insights' })).toBeInTheDocument()
    expect(app).toHaveClass('app--insights-open')
    expect(app).not.toHaveClass('app--adjustments-open')
    expect(getAdjustmentsTrigger()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: 'Palette insights' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(getHexes()).toEqual(original)
    expect(window.location.search).toBe(searchBefore)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)

    // Switching back opens a fresh adjustment session with zeroed controls.
    await user.click(getAdjustmentsTrigger())
    const freshPanel = getAdjustmentsPanel()
    expect(screen.queryByRole('complementary', { name: 'Palette insights' })).toBeNull()
    expect(within(freshPanel).getByRole('slider', { name: 'Hue' })).toHaveValue('0')
    expect(within(freshPanel).getByRole('slider', { name: 'Saturation' })).toHaveValue('0')
    expect(app).toHaveClass('app--adjustments-open')
    expect(screen.getByRole('button', { name: 'Palette insights' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })

  it('shrinks the stage and recalculates palette/header layout while open', async () => {
    const user = userEvent.setup()
    const originalWidth = window.innerWidth
    try {
      setViewportWidth(1024)
      const colors = Array.from(
        { length: 15 },
        (_, index) => `#${(index + 1).toString(16).padStart(6, '0').toUpperCase()}`,
      )
      setUrlPalette(colors)
      const { container } = render(<App />)
      const app = container.querySelector('.app') as HTMLElement
      expect(app).toHaveClass('app--columns')
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('328px')

      await user.click(getAdjustmentsTrigger())
      expect(app).toHaveClass('app--adjustments-open')
      expect(app).toHaveClass('app--stacked')
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('328px')
      expect(container.querySelector('.picker-row')).toBeNull()

      setViewportWidth(720)
      expect(getAdjustmentsPanel()).toBeInTheDocument()
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('320px')
      expect(app).toHaveClass('app--stacked')
      expect(container.querySelector('.picker-row')).not.toBeNull()

      // Below the docking breakpoint it becomes a fixed drawer; stage width stays full.
      setViewportWidth(600)
      expect(getAdjustmentsPanel()).toBeInTheDocument()
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('0px')

      // Closing restores the layout and clears the sidebar state.
      await user.click(screen.getByRole('button', { name: 'Close palette adjustments' }))
      setViewportWidth(1024)
      expect(screen.queryByRole('complementary', { name: 'Palette adjustments' })).toBeNull()
      expect(app).not.toHaveClass('app--adjustments-open')
      expect(app).toHaveClass('app--columns')
    } finally {
      act(() => {
        setViewportWidth(originalWidth)
      })
    }
  })
})
