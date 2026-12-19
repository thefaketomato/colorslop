import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import { ADJUSTMENTS_SIDEBAR_ID } from './components/PaletteAdjustments'
import { STORAGE_KEY } from './config'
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
})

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
    expect(within(panel).getByText('0°')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Reset' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Apply' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Cancel' })).toBeEnabled()

    // Live preview only: palette changes, but URL/storage/undo do not.
    fireEvent.change(hue, { target: { value: '60' } })
    expect(hue).toHaveValue('60')
    expect(within(panel).getByText('+60°')).toBeInTheDocument()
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
    expect(within(panel).getByText('+180°')).toBeInTheDocument()
    await user.keyboard('{Home}')
    expect(hue).toHaveValue('-180')
    expect(within(panel).getByText('-180°')).toBeInTheDocument()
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
      screen.getByRole('group', { name: `Color 2 of 4: #00FF00, locked` }),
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
    }
    expect(within(panel).getByRole('button', { name: 'Reset' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Apply' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Cancel' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    await user.click(within(panel).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('complementary', { name: 'Palette adjustments' })).toBeNull()
    expect(getHexes()).toEqual(original)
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
