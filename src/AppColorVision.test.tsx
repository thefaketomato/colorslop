import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { COLOR_VISION_SIDEBAR_ID } from './components/ColorVisionPanel'
import { HISTORY_STORAGE_KEY, STORAGE_KEY } from './config'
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

function renderPalette(colors: string[], extra = '') {
  setUrlPalette(colors, extra)
  return { colors, ...render(<App />) }
}

function renderWithPalette(count: number, extra = '') {
  return renderPalette(BASE_PALETTE.slice(0, count), extra)
}

function getHexes(): string[] {
  return screen
    .getAllByRole('button', { name: /^Edit color #[0-9A-F]{6}$/ })
    .map((button) => button.textContent ?? '')
}

function getDisplayValues(): Array<{ original: string; altered: string | null }> {
  return Array.from(document.querySelectorAll<HTMLElement>('.swatch')).map((element) => ({
    original:
      element.querySelector('.swatch__hex:not(.swatch__hex--altered)')?.textContent ?? '',
    altered: element.querySelector('.swatch__hex--altered')?.textContent ?? null,
  }))
}

function getSwatchStyles(): Array<{
  swatch: string
  ink: string
  hex: string
  altered: string | null
}> {
  return Array.from(document.querySelectorAll<HTMLElement>('.swatch')).map((element) => ({
    swatch: element.style.getPropertyValue('--swatch'),
    ink: element.style.getPropertyValue('--ink'),
    hex: element.querySelector('.swatch__hex:not(.swatch__hex--altered)')?.textContent ?? '',
    altered: element.querySelector('.swatch__hex--altered')?.textContent ?? null,
  }))
}

function getHistoryEntries(): Array<{
  colors: string[]
  harmony: string
  mood: string
}> {
  const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY)
  return raw ? JSON.parse(raw).entries : []
}

function getVisionTrigger(): HTMLElement {
  return screen.getByRole('button', { name: /^Color vision: / })
}

function getVisionPanel(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Color vision simulation' })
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
  it('opens as a right sidebar, shows dual values for all modes, and keeps preview state unchanged', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const { colors } = renderWithPalette(3)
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
    expect(within(panel).getByText(/shows its original value alongside the active effect name/)).toBeInTheDocument()
    expect(within(panel).getByText(/Reloading resets simulation to Off/)).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Exit simulation' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Apply filter to palette' })).toBeDisabled()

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
      expect(within(panel).getByRole('button', { name: 'Apply filter to palette' })).toBeEnabled()
      expect(within(panel).getByText(`Simulating ${label.toLowerCase()}`)).toBeInTheDocument()
      expect(
        screen.queryByRole('region', { name: 'Color vision simulation active' }),
      ).toBeNull()

      const styles = getSwatchStyles()
      const values = getDisplayValues()
      expect(styles).toHaveLength(colors.length)
      styles.forEach((entry, index) => {
        const simulated = simulateColorVision(colors[index], mode)
        expect(entry.swatch).toBe(simulated)
        expect(entry.ink).toBe(readableInk(simulated))
        expect(entry.hex).toBe(colors[index])
        expect(entry.altered).toBe(simulated)
        expect(values[index]).toEqual({ original: colors[index], altered: simulated })
      })

      colors.forEach((hex, index) => {
        const simulated = simulateColorVision(hex, mode)
        const swatch = screen.getByRole('group', {
          name: `Color ${index + 1} of ${colors.length}: ${hex} original, ${simulated} ${label.toLowerCase()}`,
        })
        expect(within(swatch).getByText('Original')).toBeInTheDocument()
        expect(within(swatch).getByText(label)).toBeInTheDocument()
        expect(within(swatch).queryByText('Altered')).toBeNull()
        expect(
          within(swatch).getByRole('button', { name: `Edit original color ${hex}` }),
        ).toBeInTheDocument()
        expect(
          within(swatch).getByRole('button', { name: `Copy original ${hex}` }),
        ).toBeInTheDocument()
        expect(
          within(swatch).getByRole('button', {
            name: `Copy ${label.toLowerCase()} color ${simulated}`,
          }),
        ).toBeInTheDocument()
      })

      // Previewing stays view-only: no history, undo, storage, or URL changes.
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
      expect(window.location.search).toBe(searchBefore)
      expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
      expect(getDisplayValues().map((entry) => entry.original)).toEqual(colors)
    }

    // Copy actions identify original vs altered values unambiguously.
    const firstAltered = simulateColorVision('#FF0000', 'achromatopsia')
    await user.click(screen.getByRole('button', { name: 'Copy original #FF0000' }))
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('#FF0000'))
    expect(screen.getByRole('status')).toHaveTextContent('Copied original #FF0000')

    await user.click(
      screen.getByRole('button', { name: `Copy achromatopsia color ${firstAltered}` }),
    )
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(firstAltered))
    expect(screen.getByRole('status')).toHaveTextContent(`Copied achromatopsia ${firstAltered}`)

    // Inline editing remains anchored to the original color.
    await user.click(screen.getByRole('button', { name: 'Edit original color #FF0000' }))
    expect(
      screen.getByRole('textbox', { name: 'Original hex code for color 1' }),
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Edit original color #FF0000' })).toHaveFocus()

    // The panel's exit action turns simulation off while keeping the panel open.
    await user.click(within(panel).getByRole('button', { name: 'Exit simulation' }))
    expect(getVisionPanel()).toBeInTheDocument()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(getVisionTrigger()).toHaveAttribute('data-active', 'false')
    expect(within(panel).getByRole('radio', { name: /^Off/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(within(panel).getByRole('button', { name: 'Exit simulation' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Apply filter to palette' })).toBeDisabled()
    expect(document.querySelectorAll('.swatch__hex--altered')).toHaveLength(0)
    expect(
      screen.queryByRole('region', { name: 'Color vision simulation active' }),
    ).toBeNull()
    expect(getSwatchStyles()).toEqual(
      colors.map((hex) => ({ swatch: hex, ink: readableInk(hex), hex, altered: null })),
    )
    expect(getHexes()).toEqual(colors)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storageBefore)
    expect(window.location.search).toBe(searchBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    await user.click(within(panel).getByRole('button', { name: 'Close color vision simulation' }))
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(getVisionTrigger()).toHaveFocus()
  })

  it('edits only original colors while previewing and keeps the simulation active', async () => {
    const user = userEvent.setup()
    const { colors } = renderWithPalette(3)
    await user.click(getVisionTrigger())
    const panel = getVisionPanel()
    await user.click(within(panel).getByRole('radio', { name: /^Protanopia/ }))

    const originalAltered = simulateColorVision('#FF0000', 'protanopia')
    await user.click(screen.getByRole('button', { name: 'Edit original color #FF0000' }))
    const input = screen.getByRole('textbox', { name: 'Original hex code for color 1' })
    await user.clear(input)
    await user.type(input, '123456{Enter}')

    const nextAltered = simulateColorVision('#123456', 'protanopia')
    expect(getDisplayValues()[0]).toEqual({ original: '#123456', altered: nextAltered })
    expect(screen.queryByRole('region', { name: 'Color vision simulation active' })).toBeNull()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Protanopia')
    expect(new URLSearchParams(window.location.search).get('palette')).toBe('123456-00FF00-0000FF')
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}').colors).toEqual([
      '#123456',
      '#00FF00',
      '#0000FF',
    ])
    expect(getHistoryEntries()[0]?.colors).toEqual(['#123456', '#00FF00', '#0000FF'])

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getDisplayValues()).toEqual(
      colors.map((hex) => ({ original: hex, altered: simulateColorVision(hex, 'protanopia') })),
    )
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Protanopia')
    expect(getVisionPanel()).toBeInTheDocument()
    expect(getHistoryEntries()).toHaveLength(1)
    expect(originalAltered).not.toBe('#FF0000')
  })

  it('applies the filter to unlocked swatches, records history, and returns simulation to Off', async () => {
    const user = userEvent.setup()
    const { colors: original } = renderWithPalette(4, '&harmony=triadic&mood=vivid')
    await user.click(screen.getByRole('button', { name: 'Lock color #00FF00' }))
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(getHistoryEntries()).toHaveLength(0)

    await user.click(getVisionTrigger())
    const panel = getVisionPanel()
    await user.click(within(panel).getByRole('radio', { name: /^Protanopia/ }))

    const expected = original.map((hex, index) =>
      index === 1 ? hex : simulateColorVision(hex, 'protanopia'),
    )
    expect(expected).not.toEqual(original)

    await user.click(within(panel).getByRole('button', { name: 'Apply filter to palette' }))

    // Focus stays in the panel on the selected Off radio after Apply disables itself.
    expect(within(panel).getByRole('radio', { name: /^Off/ })).toHaveFocus()
    expect(within(panel).getByRole('radio', { name: /^Off/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(within(panel).getByRole('button', { name: 'Apply filter to palette' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Exit simulation' })).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Applied Protanopia to palette')
    expect(getVisionPanel()).toBeInTheDocument()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(getVisionTrigger()).toHaveAttribute('data-active', 'false')
    expect(
      screen.queryByRole('region', { name: 'Color vision simulation active' }),
    ).toBeNull()

    expect(getHexes()).toEqual(expected)
    expect(getDisplayValues()).toEqual(expected.map((hex) => ({ original: hex, altered: null })))
    expect(getSwatchStyles()).toEqual(
      expected.map((hex) => ({ swatch: hex, ink: readableInk(hex), hex, altered: null })),
    )
    // Locked swatch keeps its original color and lock flag.
    expect(screen.getByRole('button', { name: 'Unlock color #00FF00' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    const expectedToken = expected.map((hex) => hex.slice(1)).join('-')
    expect(new URLSearchParams(window.location.search).get('palette')).toBe(expectedToken)
    expect(new URLSearchParams(window.location.search).get('harmony')).toBe('triadic')
    expect(new URLSearchParams(window.location.search).get('mood')).toBe('vivid')
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')).toMatchObject({
      colors: expected,
      locked: [false, true, false, false],
      harmony: 'triadic',
      mood: 'vivid',
    })
    expect(getHistoryEntries()).toHaveLength(1)
    expect(getHistoryEntries()[0]).toMatchObject({
      colors: expected,
      harmony: 'triadic',
      mood: 'vivid',
    })
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()

    // Undo restores the original palette and leaves simulation Off; redo reapplies.
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(within(panel).getByRole('radio', { name: /^Off/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Redo last change' })).toBeEnabled()
    expect(document.querySelectorAll('.swatch__hex--altered')).toHaveLength(0)
    expect(new URLSearchParams(window.location.search).get('palette')).toBe(
      original.map((hex) => hex.slice(1)).join('-'),
    )
    expect(getHistoryEntries()).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Redo last change' }))
    expect(getHexes()).toEqual(expected)
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(screen.getByRole('button', { name: 'Redo last change' })).toBeDisabled()
    expect(new URLSearchParams(window.location.search).get('palette')).toBe(expectedToken)
    expect(getHistoryEntries()).toHaveLength(1)
  })

  it('disables Apply for all-locked palettes without recording history', async () => {
    const user = userEvent.setup()
    const colors = BASE_PALETTE.slice(0, 3)
    renderPalette(colors)
    await user.click(screen.getByRole('button', { name: 'Lock color #FF0000' }))
    await user.click(screen.getByRole('button', { name: 'Lock color #00FF00' }))
    await user.click(screen.getByRole('button', { name: 'Lock color #0000FF' }))
    const historyBefore = getHistoryEntries()

    await user.click(getVisionTrigger())
    const panel = getVisionPanel()
    await user.click(within(panel).getByRole('radio', { name: /^Deuteranopia/ }))

    const apply = within(panel).getByRole('button', { name: 'Apply filter to palette' })
    expect(apply).toBeDisabled()
    expect(apply).toHaveAttribute('title', 'All colors are locked')
    expect(within(panel).getByText('All colors are locked')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Exit simulation' })).toBeEnabled()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Deuteranopia')
    expect(getDisplayValues()).toEqual(
      colors.map((hex) => ({ original: hex, altered: simulateColorVision(hex, 'deuteranopia') })),
    )
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(getHistoryEntries()).toEqual(historyBefore)
    expect(getDisplayValues().map((entry) => entry.original)).toEqual(colors)
  })

  it('disables Apply when the simulation would not change any unlocked color', async () => {
    const user = userEvent.setup()
    const colors = ['#808080', '#000000', '#FFFFFF']
    renderPalette(colors)
    await user.click(getVisionTrigger())
    const panel = getVisionPanel()
    await user.click(within(panel).getByRole('radio', { name: /^Achromatopsia/ }))

    const apply = within(panel).getByRole('button', { name: 'Apply filter to palette' })
    expect(apply).toBeDisabled()
    expect(apply).toHaveAttribute('title', 'No colors would change')
    expect(within(panel).getByText('No colors would change')).toBeInTheDocument()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Achromatopsia')
    expect(within(panel).getByRole('button', { name: 'Exit simulation' })).toBeEnabled()
    expect(getDisplayValues()).toEqual(
      colors.map((hex) => ({ original: hex, altered: hex })),
    )
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(getHistoryEntries()).toHaveLength(0)
    expect(window.localStorage.getItem(STORAGE_KEY)).not.toContain('achromatopsia')
  })

  it('shares the single right-sidebar slot, stays live via palette shortcuts, and keeps insights on original colors', async () => {
    const user = userEvent.setup()
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(31))
    const { colors: original } = renderWithPalette(3)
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
    expect(
      screen.queryByRole('region', { name: 'Color vision simulation active' }),
    ).toBeNull()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    // Space generates while the non-editable panel has focus; simulation stays active.
    await user.keyboard(' ')
    expect(getVisionPanel()).toBeInTheDocument()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Deuteranopia')
    expect(getVisionTrigger()).not.toHaveFocus()
    const generated = getDisplayValues().map((entry) => entry.original)
    expect(generated).not.toEqual(original)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()
    getSwatchStyles().forEach((entry, index) => {
      const simulated = simulateColorVision(generated[index], 'deuteranopia')
      expect(entry.swatch).toBe(simulated)
      expect(entry.ink).toBe(readableInk(simulated))
      expect(entry.hex).toBe(generated[index])
      expect(entry.altered).toBe(simulated)
    })
    expect(
      screen.queryByRole('region', { name: 'Color vision simulation active' }),
    ).toBeNull()

    // Undo removes the generation entry only; simulation and panel stay active.
    await user.keyboard('{Control>}z{/Control}')
    expect(getDisplayValues().map((entry) => entry.original)).toEqual(original)
    expect(getVisionPanel()).toBeInTheDocument()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Deuteranopia')
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    getSwatchStyles().forEach((entry, index) => {
      const simulated = simulateColorVision(original[index], 'deuteranopia')
      expect(entry.swatch).toBe(simulated)
      expect(entry.hex).toBe(original[index])
      expect(entry.altered).toBe(simulated)
    })

    // Switching to insights closes the vision panel, but keeps simulation
    // active with dual swatch values and reports the original palette colors.
    await user.click(screen.getByRole('button', { name: 'Palette insights' }))
    expect(screen.queryByRole('complementary', { name: 'Color vision simulation' })).toBeNull()
    const insights = screen.getByRole('complementary', { name: 'Palette insights' })
    expect(
      screen.queryByRole('region', { name: 'Color vision simulation active' }),
    ).toBeNull()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Deuteranopia')
    expect(within(insights).getByRole('rowheader', { name: /#1 #FF0000/ })).toBeInTheDocument()
    getSwatchStyles().forEach((entry, index) => {
      const simulated = simulateColorVision(original[index], 'deuteranopia')
      expect(entry.swatch).toBe(simulated)
      expect(entry.hex).toBe(original[index])
      expect(entry.altered).toBe(simulated)
    })

    // Reopening the vision panel replaces insights under the single-sidebar rule.
    await user.click(getVisionTrigger())
    expect(screen.queryByRole('complementary', { name: 'Palette insights' })).toBeNull()
    const reopened = getVisionPanel()
    await user.click(within(reopened).getByRole('button', { name: 'Exit simulation' }))
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Off')
    expect(app).toHaveClass('app--vision-open')
    expect(app).not.toHaveClass('app--insights-open')
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(document.querySelectorAll('.swatch__hex--altered')).toHaveLength(0)
  })

  it('supports keyboard navigation, Escape, and resets on reload without persisting', async () => {
    const user = userEvent.setup()
    setViewportWidth(1024)
    const colors = BASE_PALETTE.slice(0, 3)
    const { unmount } = renderPalette(colors)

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
    expect(
      screen.queryByRole('region', { name: 'Color vision simulation active' }),
    ).toBeNull()
    expect(new URLSearchParams(window.location.search).get('vision')).toBeNull()
    expect(window.localStorage.getItem(STORAGE_KEY) ?? '').not.toContain('vision')
    expect(getDisplayValues()).toEqual(
      colors.map((hex) => ({ original: hex, altered: simulateColorVision(hex, 'tritanopia') })),
    )

    // Escape closes the panel without changing or exiting the simulation.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('complementary', { name: 'Color vision simulation' })).toBeNull()
    expect(getVisionTrigger()).toHaveFocus()
    expect(getVisionTrigger()).toHaveAttribute('aria-label', 'Color vision: Tritanopia')
    expect(getVisionTrigger()).toHaveAttribute('aria-expanded', 'false')
    expect(getDisplayValues()).toEqual(
      colors.map((hex) => ({ original: hex, altered: simulateColorVision(hex, 'tritanopia') })),
    )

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
    expect(
      screen.queryByRole('region', { name: 'Color vision simulation active' }),
    ).toBeNull()
    expect(getHexes()).toEqual(colors)
    expect(getDisplayValues()).toEqual(colors.map((hex) => ({ original: hex, altered: null })))
    expect(getSwatchStyles().map((entry) => entry.swatch)).toEqual(colors)
  })

  it('places the vision trigger in the toolbar or the compact picker row based on stage width', () => {
    const originalWidth = window.innerWidth
    try {
      setViewportWidth(1024)
      renderPalette(BASE_PALETTE.slice(0, 3))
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
