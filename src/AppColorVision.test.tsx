import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { COLOR_VISION_SIDEBAR_ID } from './components/ColorVisionPanel'
import { STORAGE_KEY } from './config'
import { readableInk } from './lib/color'
import {
  COLOR_VISION_APPROXIMATION_NOTE,
  simulateColorVision,
  type ColorVisionMode,
} from './lib/colorVision'
import { computeSidebarWidth } from './lib/layout'

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF']

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function setUrlPalette(colors: string[], extra = ''): void {
  const token = colors.map((hex) => hex.slice(1)).join('-')
  window.history.replaceState(null, '', `/?palette=${token}${extra}`)
}

function getHexes(): string[] {
  return screen
    .getAllByRole('button', { name: /^Edit color #[0-9A-F]{6}$/ })
    .map((button) => button.textContent ?? '')
}

function renderWithPalette(count: number, extra = ''): string[] {
  const colors = BASE_PALETTE.slice(0, count)
  setUrlPalette(colors, extra)
  render(<App />)
  return colors
}

function getSwatchStyles(): Array<{ swatch: string; ink: string; hex: string }> {
  return Array.from(document.querySelectorAll<HTMLElement>('.swatch')).map((element) => ({
    swatch: element.style.getPropertyValue('--swatch'),
    ink: element.style.getPropertyValue('--ink'),
    hex: element.querySelector('.swatch__hex')?.textContent ?? '',
  }))
}

function getVisionTrigger(): HTMLElement {
  return screen.getByRole('button', { name: /^Color vision: / })
}

function getVisionPanel(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Color vision simulation' })
}

function getBanner(): HTMLElement {
  return screen.getByRole('region', { name: 'Color vision simulation active' })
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

describe('color vision simulation', () => {
  it('opens as a right sidebar, simulates all swatches, and keeps original values and state', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const colors = renderWithPalette(3)
    const storageBefore = window.localStorage.getItem(STORAGE_KEY)
    const searchBefore = window.location.search
    const app = document.querySelector('.app') as HTMLElement

    const trigger = getVisionTrigger()
    expect(trigger).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).not.toHaveAttribute('aria-controls')
    expect(trigger).toHaveAttribute('data-active', 'false')
    expect(screen.queryByRole('region', { name: 'Color vision simulation active' })).toBeNull()
    expect(app.style.getPropertyValue('--sidebar-width')).toBe(`${computeSidebarWidth(1024)}px`)

    await user.click(trigger)
    const panel = getVisionPanel()
    expect(panel.tagName).toBe('ASIDE')
    expect(panel.id).toBe(COLOR_VISION_SIDEBAR_ID)
    expect(panel).toHaveClass('insights-sidebar', 'vision-sidebar')
    expect(panel.parentElement).toBe(app)
    expect(panel.previousElementSibling).toBe(document.querySelector('.stage'))
    expect(panel).toHaveFocus()
    expect(app).toHaveClass('app--vision-open')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveAttribute('aria-controls', COLOR_VISION_SIDEBAR_ID)
    expect(within(panel).getByRole('heading', { name: 'Color vision simulation' })).toBeInTheDocument()
    expect(within(panel).getByText(new RegExp(COLOR_VISION_APPROXIMATION_NOTE))).toBeInTheDocument()
    expect(within(panel).getByText(/Reloading resets simulation to Off/)).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Exit simulation' })).toBeDisabled()

    const group = within(panel).getByRole('radiogroup', { name: 'Color vision simulation' })
    const radios = within(group).getAllByRole('radio')
    expect(radios).toHaveLength(5)
    expect(radios.map((radio) => radio.textContent)).toEqual([
      expect.stringMatching(/^Off/),
      expect.stringMatching(/^Protanopia/),
      expect.stringMatching(/^Deuteranopia/),
      expect.stringMatching(/^Tritanopia/),
      expect.stringMatching(/^Achromatopsia/),
    ])
    expect(within(group).getByRole('radio', { name: /^Off/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )

    const modes: Array<[ColorVisionMode, string]> = [
      ['protanopia', 'Protanopia'],
      ['deuteranopia', 'Deuteranopia'],
      ['tritanopia', 'Tritanopia'],
      ['achromatopsia', 'Achromatopsia'],
    ]

    for (const [mode, label] of modes) {
      await user.click(within(panel).getByRole('radio', { name: new RegExp(`^${label}`) }))

      expect(getVisionPanel()).toBeInTheDocument()
      expect(getVisionTrigger()).toHaveAttribute('aria-label', `Color vision: ${label}`)
      expect(getVisionTrigger()).toHaveAttribute('aria-expanded', 'true')
      expect(getVisionTrigger()).toHaveAttribute('data-active', 'true')
      expect(within(panel).getByRole('radio', { name: new RegExp(`^${label}`) })).toHaveAttribute(
        'aria-checked',
        'true',
      )
      expect(within(panel).getByRole('button', { name: 'Exit simulation' })).toBeEnabled()
      expect(within(panel).getByText(`Simulating ${label.toLowerCase()}`)).toBeInTheDocument()

      const banner = getBanner()
      expect(
        within(banner).getByText(
          `Simulating ${label.toLowerCase()} — hex codes remain original`,
        ),
      ).toBeInTheDocument()
      expect(within(banner).getByText(COLOR_VISION_APPROXIMATION_NOTE)).toBeInTheDocument()
      expect(
        within(banner).getByRole('button', { name: 'Exit color vision simulation' }),
      ).toBeInTheDocument()

      const styles = getSwatchStyles()
      expect(styles).toHaveLength(colors.length)
      styles.forEach((entry, index) => {
        const simulated = simulateColorVision(colors[index], mode)
        expect(entry.swatch).toBe(simulated)
        expect(entry.ink).toBe(readableInk(simulated))
        // Hex label stays original even while the background is simulated.
        expect(entry.hex).toBe(colors[index])
      })
      colors.forEach((hex, index) => {
        expect(
          screen.getByRole('group', {
            name: `Color ${index + 1} of ${colors.length}: ${hex}`,
          }),
        ).toBeInTheDocument()
        expect(screen.getByRole('button', { name: `Edit color ${hex}` })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: `Copy ${hex}` })).toBeInTheDocument()
      })

      // View-only: no history or persisted/URL state changes.
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
      expect(window.location.search).toBe(searchBefore)
      expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
      expect(getHexes()).toEqual(colors)
    }

    // Copy still copies the original hex, not the simulated one.
    await user.click(screen.getByRole('button', { name: 'Copy #FF0000' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('#FF0000'))

    // The panel's exit action turns simulation off while keeping the panel open.
    await user.click(within(panel).getByRole('button', { name: 'Exit simulation' }))
    expect(screen.queryByRole('region', { name: 'Color vision simulation active' })).toBeNull()
    expect(getVisionPanel()).toBeInTheDocument()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(getVisionTrigger()).toHaveAttribute('data-active', 'false')
    expect(within(panel).getByRole('radio', { name: /^Off/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(within(panel).getByRole('button', { name: 'Exit simulation' })).toBeDisabled()
    expect(getSwatchStyles()).toEqual(
      colors.map((hex) => ({ swatch: hex, ink: readableInk(hex), hex })),
    )

    // Re-enable a mode, then use the banner's quick exit.
    await user.click(within(panel).getByRole('radio', { name: /^Protanopia/ }))
    expect(getBanner()).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Exit color vision simulation' }))
    expect(screen.queryByRole('region', { name: 'Color vision simulation active' })).toBeNull()
    expect(getVisionPanel()).toBeInTheDocument()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(getSwatchStyles()).toEqual(
      colors.map((hex) => ({ swatch: hex, ink: readableInk(hex), hex })),
    )
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(window.location.search).toBe(searchBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    await user.click(within(panel).getByRole('button', { name: 'Close color vision simulation' }))
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(getVisionTrigger()).toHaveFocus()
  })

  it('shares the single right-sidebar slot, stays live via palette shortcuts, and keeps insights on original colors', async () => {
    const user = userEvent.setup()
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(31))
    const original = renderWithPalette(3)
    const app = document.querySelector('.app') as HTMLElement

    await user.click(screen.getByRole('button', { name: 'Palette insights' }))
    expect(screen.getByRole('complementary', { name: 'Palette insights' })).toBeInTheDocument()

    // Opening color vision replaces the insights panel in the single sidebar slot.
    await user.click(getVisionTrigger())
    expect(screen.queryByRole('complementary', { name: 'Palette insights' })).toBeNull()
    const panel = getVisionPanel()
    expect(app).toHaveClass('app--vision-open')
    expect(app).not.toHaveClass('app--insights-open')
    expect(panel).toHaveFocus()

    await user.click(within(panel).getByRole('radio', { name: /^Deuteranopia/ }))
    expect(getBanner()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    // Space generates while the non-editable panel has focus; simulation stays active.
    await user.keyboard(' ')
    expect(getVisionPanel()).toBeInTheDocument()
    expect(getBanner()).toBeInTheDocument()
    expect(getVisionTrigger()).not.toHaveFocus()
    const generated = getHexes()
    expect(generated).not.toEqual(original)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()
    getSwatchStyles().forEach((entry, index) => {
      expect(entry.swatch).toBe(simulateColorVision(generated[index], 'deuteranopia'))
    })

    // Undo removes the generation entry only; simulation and panel stay active.
    await user.keyboard('{Control>}z{/Control}')
    expect(getHexes()).toEqual(original)
    expect(getVisionPanel()).toBeInTheDocument()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Deuteranopia')
    expect(getBanner()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    getSwatchStyles().forEach((entry, index) => {
      expect(entry.swatch).toBe(simulateColorVision(original[index], 'deuteranopia'))
    })

    // Switching back to insights closes the vision panel, but keeps simulation
    // active and reports the original palette colors.
    await user.click(screen.getByRole('button', { name: 'Palette insights' }))
    expect(screen.queryByRole('complementary', { name: 'Color vision simulation' })).toBeNull()
    const insights = screen.getByRole('complementary', { name: 'Palette insights' })
    expect(getBanner()).toBeInTheDocument()
    expect(within(insights).getByRole('rowheader', { name: /#1 #FF0000/ })).toBeInTheDocument()
    getSwatchStyles().forEach((entry, index) => {
      expect(entry.swatch).toBe(simulateColorVision(original[index], 'deuteranopia'))
    })

    // Exiting via the banner does not close the insights sidebar.
    await user.click(screen.getByRole('button', { name: 'Exit color vision simulation' }))
    expect(
      screen.queryByRole('region', { name: 'Color vision simulation active' }),
    ).not.toBeInTheDocument()
    expect(insights).toBeInTheDocument()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(app).toHaveClass('app--insights-open')
    expect(app).not.toHaveClass('app--vision-open')
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('supports keyboard navigation, Escape, and resets on reload without persisting', async () => {
    const user = userEvent.setup()
    setViewportWidth(1024)
    const colors = BASE_PALETTE.slice(0, 3)
    setUrlPalette(colors)
    const { unmount } = render(<App />)

    const trigger = getVisionTrigger()
    trigger.focus()
    await user.keyboard('{Enter}')
    let panel = getVisionPanel()
    expect(panel).toHaveFocus()

    const offRadio = within(panel).getByRole('radio', { name: /^Off/ })
    offRadio.focus()
    await user.keyboard('{ArrowDown}')
    expect(within(panel).getByRole('radio', { name: /^Protanopia/ })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(within(panel).getByRole('radio', { name: /^Deuteranopia/ })).toHaveFocus()
    await user.keyboard('{End}')
    expect(within(panel).getByRole('radio', { name: /^Achromatopsia/ })).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    const tritanopia = within(panel).getByRole('radio', { name: /^Tritanopia/ })
    expect(tritanopia).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(tritanopia).toHaveAttribute('aria-checked', 'true')
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Tritanopia')
    expect(getVisionTrigger()).toHaveAttribute('aria-expanded', 'true')
    expect(getBanner()).toBeInTheDocument()
    expect(new URLSearchParams(window.location.search).get('vision')).toBeNull()
    expect(window.localStorage.getItem(STORAGE_KEY) ?? '').not.toContain('vision')

    // Escape closes the panel without changing or exiting the simulation.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('complementary', { name: 'Color vision simulation' })).toBeNull()
    expect(getVisionTrigger()).toHaveFocus()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Tritanopia')
    expect(getVisionTrigger()).toHaveAttribute('aria-expanded', 'false')
    expect(getBanner()).toBeInTheDocument()

    // Reopening shows the currently selected mode.
    await user.keyboard('{Enter}')
    panel = getVisionPanel()
    expect(within(panel).getByRole('radio', { name: /^Tritanopia/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )

    // Reloading resets simulation to Off and keeps the original palette.
    unmount()
    render(<App />)
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(screen.queryByRole('region', { name: 'Color vision simulation active' })).toBeNull()
    expect(getHexes()).toEqual(colors)
    expect(getSwatchStyles().map((entry) => entry.swatch)).toEqual(colors)
  })

  it('places the vision trigger in the toolbar or the compact picker row based on stage width', () => {
    const originalWidth = window.innerWidth
    try {
      setViewportWidth(1024)
      setUrlPalette(BASE_PALETTE.slice(0, 3))
      render(<App />)
      expect(document.querySelector('.toolbar .style-picker--vision')).not.toBeNull()
      expect(document.querySelector('.picker-row .style-picker--vision')).toBeNull()

      setViewportWidth(560)
      expect(document.querySelector('.picker-row .style-picker--vision')).not.toBeNull()
      expect(document.querySelector('.toolbar .style-picker--vision')).toBeNull()
      expect(document.querySelectorAll('.picker-row .style-picker')).toHaveLength(3)

      setViewportWidth(561)
      expect(document.querySelector('.toolbar .style-picker--vision')).not.toBeNull()
      expect(document.querySelector('.picker-row')).toBeNull()
    } finally {
      setViewportWidth(originalWidth)
    }
  })
})
