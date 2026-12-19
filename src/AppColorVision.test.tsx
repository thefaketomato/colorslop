import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { STORAGE_KEY } from './config'
import { readableInk } from './lib/color'
import {
  COLOR_VISION_APPROXIMATION_NOTE,
  simulateColorVision,
  type ColorVisionMode,
} from './lib/colorVision'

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

function getBanner(): HTMLElement {
  return screen.getByRole('region', { name: 'Color vision simulation active' })
}

function setViewportWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width })
  fireEvent(window, new Event('resize'))
}

async function openVisionPicker(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(getVisionTrigger())
  return screen.getByRole('dialog', { name: 'Color vision simulation' })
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
  it('opens an accessible mode picker, simulates all swatches, and keeps original values and state', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const colors = renderWithPalette(3)
    const storageBefore = window.localStorage.getItem(STORAGE_KEY)
    const searchBefore = window.location.search

    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(getVisionTrigger()).toHaveAttribute('aria-haspopup', 'dialog')
    expect(getVisionTrigger()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('region', { name: 'Color vision simulation active' })).toBeNull()

    const dialog = await openVisionPicker(user)
    expect(getVisionTrigger()).toHaveAttribute('aria-expanded', 'true')
    expect(getVisionTrigger()).toHaveAttribute('aria-controls', dialog.id)
    expect(within(dialog).getByRole('heading', { name: 'Color vision simulation' })).toBeInTheDocument()
    expect(within(dialog).getByText(new RegExp(COLOR_VISION_APPROXIMATION_NOTE))).toBeInTheDocument()

    const group = within(dialog).getByRole('radiogroup', { name: 'Color vision simulation' })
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
    expect(within(group).getByRole('radio', { name: /^Off/ })).toHaveFocus()

    const modes: Array<[ColorVisionMode, string]> = [
      ['protanopia', 'Protanopia'],
      ['deuteranopia', 'Deuteranopia'],
      ['tritanopia', 'Tritanopia'],
      ['achromatopsia', 'Achromatopsia'],
    ]

    for (const [mode, label] of modes) {
      if (!screen.queryByRole('dialog', { name: 'Color vision simulation' })) {
        await user.click(getVisionTrigger())
      }
      const picker = screen.getByRole('dialog', { name: 'Color vision simulation' })
      await user.click(within(picker).getByRole('radio', { name: new RegExp(`^${label}`) }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(getVisionTrigger()).toHaveFocus()
      expect(getVisionTrigger()).toHaveAttribute('aria-label', `Color vision: ${label}`)
      expect(getVisionTrigger()).toHaveAttribute('aria-expanded', 'false')
      expect(getVisionTrigger()).toHaveAttribute('data-active', 'true')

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

    // Quick exit restores the original colors immediately.
    await user.click(screen.getByRole('button', { name: 'Exit color vision simulation' }))
    expect(screen.queryByRole('region', { name: 'Color vision simulation active' })).toBeNull()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(getVisionTrigger()).toHaveAttribute('data-active', 'false')
    expect(getSwatchStyles()).toEqual(
      colors.map((hex) => ({ swatch: hex, ink: readableInk(hex), hex })),
    )
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(window.location.search).toBe(searchBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('does not add undo entries or close the insights sidebar when switching modes', async () => {
    const user = userEvent.setup()
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(31))
    const original = renderWithPalette(3)

    await user.click(screen.getByRole('button', { name: 'Palette insights' }))
    const sidebar = screen.getByRole('complementary', { name: 'Palette insights' })

    await openVisionPicker(user)
    await user.click(
      within(screen.getByRole('dialog', { name: 'Color vision simulation' })).getByRole(
        'radio',
        { name: /^Deuteranopia/ },
      ),
    )
    expect(getBanner()).toBeInTheDocument()
    expect(sidebar).toBeInTheDocument()
    expect(within(sidebar).getByRole('heading', { name: 'Palette insights' })).toBeInTheDocument()
    // Insights keeps reporting the original palette colors.
    expect(within(sidebar).getByRole('rowheader', { name: /#1 #FF0000/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    await openVisionPicker(user)
    await user.click(
      within(screen.getByRole('dialog', { name: 'Color vision simulation' })).getByRole(
        'radio',
        { name: /^Tritanopia/ },
      ),
    )
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Tritanopia')
    expect(sidebar).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    // Focus returned to the trigger; the one-shot Space guard generates while
    // the sidebar and simulation stay open.
    await user.keyboard(' ')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(sidebar).toBeInTheDocument()
    expect(getBanner()).toBeInTheDocument()
    const generated = getHexes()
    expect(generated).not.toEqual(original)
    expect(getVisionTrigger()).not.toHaveFocus()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()
    getSwatchStyles().forEach((entry, index) => {
      expect(entry.swatch).toBe(simulateColorVision(generated[index], 'tritanopia'))
    })

    // Undo removes the generation entry only; simulation stays active.
    await user.keyboard('{Control>}z{/Control}')
    expect(getHexes()).toEqual(original)
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Tritanopia')
    expect(getBanner()).toBeInTheDocument()
    expect(sidebar).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    getSwatchStyles().forEach((entry, index) => {
      expect(entry.swatch).toBe(simulateColorVision(original[index], 'tritanopia'))
    })

    await user.click(within(sidebar).getByRole('button', { name: 'Close palette insights' }))
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(getBanner()).toBeInTheDocument()
  })

  it('supports keyboard navigation and Escape, and resets on reload without persisting', async () => {
    const user = userEvent.setup()
    setViewportWidth(1024)
    const colors = BASE_PALETTE.slice(0, 3)
    setUrlPalette(colors)
    const { unmount } = render(<App />)

    const trigger = getVisionTrigger()
    trigger.focus()
    await user.keyboard('{Enter}')
    let dialog = screen.getByRole('dialog', { name: 'Color vision simulation' })
    expect(within(dialog).getByRole('radio', { name: /^Off/ })).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(within(dialog).getByRole('radio', { name: /^Protanopia/ })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(within(dialog).getByRole('radio', { name: /^Deuteranopia/ })).toHaveFocus()
    await user.keyboard('{End}')
    expect(within(dialog).getByRole('radio', { name: /^Achromatopsia/ })).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(within(dialog).getByRole('radio', { name: /^Tritanopia/ })).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Tritanopia')
    expect(getVisionTrigger()).toHaveFocus()
    expect(getBanner()).toBeInTheDocument()
    expect(new URLSearchParams(window.location.search).get('vision')).toBeNull()
    expect(window.localStorage.getItem(STORAGE_KEY) ?? '').not.toContain('vision')

    // Escape cancels an open picker without changing or exiting the simulation.
    await user.keyboard('{Enter}')
    dialog = screen.getByRole('dialog', { name: 'Color vision simulation' })
    expect(within(dialog).getByRole('radio', { name: /^Tritanopia/ })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getVisionTrigger()).toHaveFocus()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Tritanopia')
    expect(getBanner()).toBeInTheDocument()

    // Reloading resets simulation to Off and keeps the original palette.
    unmount()
    render(<App />)
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(screen.queryByRole('region', { name: 'Color vision simulation active' })).toBeNull()
    expect(getHexes()).toEqual(colors)
    expect(getSwatchStyles().map((entry) => entry.swatch)).toEqual(colors)
  })

  it('places the vision picker in the toolbar or the compact picker row based on stage width', () => {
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
