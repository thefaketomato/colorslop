import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { INSIGHTS_SIDEBAR_ID } from './components/PaletteInsights'
import { contrastRatio, readableInk } from './lib/color'
import { generatePalette } from './lib/generator'
import { formatContrastRatio } from './lib/insights'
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

function getUrlParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name)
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

function getSidebar(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Palette insights' })
}

async function openInsights(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'Palette insights' }))
  return getSidebar()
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

describe('palette insights sidebar', () => {
  it('docks as a labelled complementary sidebar and shows contrast + statistics', async () => {
    const user = userEvent.setup()
    setUrlPalette(['#000000', '#808080', '#FFFFFF'])
    render(<App />)

    const trigger = screen.getByRole('button', { name: 'Palette insights' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('complementary', { name: 'Palette insights' })).not.toBeInTheDocument()

    const sidebar = await openInsights(user)
    expect(sidebar.tagName).toBe('ASIDE')
    expect(sidebar.id).toBe(INSIGHTS_SIDEBAR_ID)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveAttribute('aria-controls', INSIGHTS_SIDEBAR_ID)
    expect(sidebar).toHaveFocus()
    expect(document.querySelector('.app')).toHaveClass('app--insights-open')
    expect(within(sidebar).getByRole('heading', { name: 'Palette insights' })).toBeInTheDocument()
    expect(within(sidebar).getByText('Auto · Auto · 3 colors')).toBeInTheDocument()
    expect(within(sidebar).getByRole('heading', { name: 'Color map', level: 3 })).toBeInTheDocument()
    expect(within(sidebar).getByRole('heading', { name: 'Contrast', level: 3 })).toBeInTheDocument()
    expect(within(sidebar).getByRole('heading', { name: 'Statistics', level: 3 })).toBeInTheDocument()

    // Color map section is first and shows HSV wheel + value markers and legend.
    const sections = Array.from(sidebar.querySelectorAll('section.insights-section'))
    expect(sections[0]).toContainElement(
      within(sidebar).getByRole('heading', { name: 'Color map', level: 3 }),
    )
    const colorMapChart = within(sidebar).getByRole('img', {
      name: /Color wheel and value scale for 3 colors/,
    })
    const wheelDots = colorMapChart.querySelectorAll('.insights-wheel__dot')
    const valueDots = colorMapChart.querySelectorAll('.insights-value-scale__dot')
    expect(wheelDots).toHaveLength(3)
    expect(valueDots).toHaveLength(3)
    expect(wheelDots[0]).toHaveAttribute('title', '#1 #000000 — H 0°, S 0%, V 0%')
    expect(wheelDots[1]).toHaveAttribute('title', '#2 #808080 — H 0°, S 0%, V 50%')
    expect(valueDots[0]).toHaveAttribute('title', '#1 #000000 — H 0°, S 0%, V 0%')
    const hsvLegend = within(sidebar).getByRole('list', { name: 'HSV positions' })
    const legendItems = within(hsvLegend).getAllByRole('listitem')
    expect(legendItems).toHaveLength(3)
    expect(legendItems[0]).toHaveTextContent('Color 1 #000000')
    expect(legendItems[0]).toHaveTextContent('H 0° S 0% V 0%')
    expect(legendItems[1]).toHaveTextContent('Color 2 #808080')
    expect(legendItems[1]).toHaveTextContent('H 0° S 0% V 50%')
    expect(legendItems[2]).toHaveTextContent('H 0° S 0% V 100%')

    // Highest / lowest contrast cards with explicit normal/large AA/AAA passes.
    const highestCard = within(sidebar)
      .getByRole('heading', { name: 'Highest contrast', level: 4 })
      .closest('article') as HTMLElement
    expect(within(highestCard).getByText('21.00:1')).toBeInTheDocument()
    expect(within(highestCard).getByText('AAA', { exact: true })).toBeInTheDocument()
    expect(highestCard.querySelectorAll('.insights-pass.is-pass')).toHaveLength(4)
    expect(highestCard.querySelectorAll('.insights-pass.is-fail')).toHaveLength(0)

    const lowestCard = within(sidebar)
      .getByRole('heading', { name: 'Lowest contrast', level: 4 })
      .closest('article') as HTMLElement
    expect(
      within(lowestCard).getByText(formatContrastRatio(contrastRatio('#808080', '#FFFFFF'))),
    ).toBeInTheDocument()
    expect(within(lowestCard).getByText('AA large only')).toBeInTheDocument()
    expect(lowestCard.querySelectorAll('.insights-pass.is-pass')).toHaveLength(1)
    expect(lowestCard.querySelectorAll('.insights-pass.is-fail')).toHaveLength(3)

    // Black, gray, and white pass the 3:1 adjacent advisory.
    expect(within(sidebar).queryByText(/Adjacent advisory/)).not.toBeInTheDocument()

    // Per-swatch text contrast table. Hex stays in the accessible name even
    // though only the chip + index are shown visually in the narrow sidebar.
    const swatchTable = within(sidebar).getByRole('table', {
      name: /Contrast of each color against black and white/,
    })
    expect(within(swatchTable).getByRole('rowheader', { name: /#1 #000000/ })).toBeInTheDocument()
    expect(within(swatchTable).getByRole('rowheader', { name: /#2 #808080/ })).toBeInTheDocument()
    expect(within(swatchTable).getByRole('rowheader', { name: /#3 #FFFFFF/ })).toBeInTheDocument()
    const grayRow = within(swatchTable)
      .getByRole('rowheader', { name: /#2 #808080/ })
      .closest('tr') as HTMLElement
    expect(
      within(grayRow).getByText(formatContrastRatio(contrastRatio('#808080', '#000000'))),
    ).toBeInTheDocument()
    const darkInk = readableInk('#808080')
    expect(
      within(grayRow).getByText(formatContrastRatio(contrastRatio('#808080', darkInk))),
    ).toBeInTheDocument()
    expect(within(grayRow).getByText('Dark')).toBeInTheDocument()

    // Contrast matrix is collapsed by default and exposes ratios/pass details when opened.
    const matrixDetails = within(sidebar)
      .getByText('Pair contrast matrix')
      .closest('details') as HTMLDetailsElement
    expect(matrixDetails).not.toBeNull()
    expect(matrixDetails).not.toHaveAttribute('open')
    expect(within(matrixDetails).getByText('3 × 3')).toBeInTheDocument()
    await user.click(within(sidebar).getByText('Pair contrast matrix'))
    expect(matrixDetails).toHaveAttribute('open')

    const matrixRegion = within(sidebar).getByRole('region', { name: /Pair contrast matrix/ })
    expect(matrixRegion).toHaveAttribute('tabindex', '0')
    expect(
      within(matrixRegion).getByRole('cell', {
        name: 'Swatches 1 and 3: 21.00:1. Normal text: AA pass, AAA pass; Large text: AA pass, AAA pass.',
      }),
    ).toBeInTheDocument()
    expect(
      within(matrixRegion).getByRole('cell', {
        name: 'Swatches 2 and 3: 3.95:1. Normal text: AA fail, AAA fail; Large text: AA pass, AAA fail.',
      }),
    ).toBeInTheDocument()
    expect(
      within(matrixRegion).getByRole('cell', {
        name: /Swatches 1 and 1: 1\.00:1\. Normal text: AA fail, AAA fail; Large text: AA fail, AAA fail\./,
      }),
    ).toBeInTheDocument()

    const legend = within(sidebar).getByRole('list', { name: 'Contrast tier legend' })
    expect(within(legend).getByText(/normal AA\/AAA, large AA\/AAA/)).toBeInTheDocument()
    expect(within(legend).getByText(/large text AA only/)).toBeInTheDocument()

    // Statistics tiles and closest-pair details (trimmed to meaningful measures).
    expect(
      Array.from(sidebar.querySelectorAll('.insights-stat__label')).map(
        (element) => element.textContent,
      ),
    ).toEqual(['Lightness', 'Average chroma', 'Hue spread'])
    expect(within(sidebar).getByText('0.00–1.00')).toBeInTheDocument()
    expect(within(sidebar).getByText('average 0.53')).toBeInTheDocument()
    expect(within(sidebar).getByText('0.000')).toBeInTheDocument()
    expect(within(sidebar).getAllByText('—').length).toBeGreaterThanOrEqual(1)
    expect(within(sidebar).getByText('No chromatic colors')).toBeInTheDocument()
    expect(within(sidebar).queryByText('Hue families')).not.toBeInTheDocument()
    expect(within(sidebar).queryByText('Spacing target')).not.toBeInTheDocument()
    expect(within(sidebar).getByText('ΔE 0.400')).toBeInTheDocument()
    expect(within(sidebar).queryByText(/spacing target/i)).not.toBeInTheDocument()
    expect(within(sidebar).queryByText(/Near-duplicate warning/)).not.toBeInTheDocument()

    await user.click(within(sidebar).getByRole('button', { name: 'Close palette insights' }))
    expect(screen.queryByRole('complementary', { name: 'Palette insights' })).not.toBeInTheDocument()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).not.toHaveAttribute('aria-controls')
    expect(trigger).toHaveFocus()
  })

  it('draws overlapping colors at exact wheel coordinates and raises legend entries', async () => {
    const user = userEvent.setup()
    setUrlPalette(['#808080', '#999999', '#AAAAAA'])
    render(<App />)
    const sidebar = await openInsights(user)
    const chart = within(sidebar).getByRole('img', { name: /Color wheel and value scale/ })
    const wheelDots = Array.from(chart.querySelectorAll<HTMLElement>('.insights-wheel__dot'))
    const valueDots = Array.from(chart.querySelectorAll<HTMLElement>('.insights-value-scale__dot'))
    expect(wheelDots).toHaveLength(3)
    // All three neutrals sit at the exact center with no rosette offsets.
    for (const dot of wheelDots) {
      expect(dot.style.left).toBe('50%')
      expect(dot.style.top).toBe('50%')
    }

    const legend = within(sidebar).getByRole('list', { name: 'HSV positions' })
    const legendButtons = within(legend).getAllByRole('button')
    expect(legendButtons).toHaveLength(3)
    expect(legendButtons[0]).toHaveAttribute('aria-pressed', 'false')

    fireEvent.pointerEnter(legendButtons[1])
    expect(wheelDots[1]).toHaveClass('is-selected')
    expect(valueDots[1]).toHaveClass('is-selected')
    expect(legendButtons[1]).toHaveAttribute('aria-pressed', 'true')
    expect(wheelDots[0]).not.toHaveClass('is-selected')
    fireEvent.pointerLeave(legendButtons[1])
    expect(wheelDots[1]).not.toHaveClass('is-selected')

    fireEvent.focus(legendButtons[2])
    expect(wheelDots[2]).toHaveClass('is-selected')
    expect(legendButtons[2]).toHaveAttribute('aria-pressed', 'true')
    fireEvent.blur(legendButtons[2])
    expect(wheelDots[2]).not.toHaveClass('is-selected')

    await user.click(legendButtons[0])
    fireEvent.pointerLeave(legendButtons[0])
    fireEvent.blur(legendButtons[0])
    expect(wheelDots[0]).toHaveClass('is-selected')
    expect(valueDots[0]).toHaveClass('is-selected')
    expect(legendButtons[0]).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps value-scale markers at exact value heights for larger same-value clusters', async () => {
    const user = userEvent.setup()
    setUrlPalette(['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF'])
    render(<App />)
    const sidebar = await openInsights(user)
    const chart = within(sidebar).getByRole('img', { name: /Color wheel and value scale/ })
    const valueDots = Array.from(chart.querySelectorAll<HTMLElement>('.insights-value-scale__dot'))
    expect(valueDots).toHaveLength(6)
    // Six full-value colors stay at the exact 100% height instead of wrapping rows.
    for (const dot of valueDots) {
      expect(dot.style.top).toBe('5%')
    }

    const wheelDots = Array.from(chart.querySelectorAll<HTMLElement>('.insights-wheel__dot'))
    expect(wheelDots[0].style.left).toBe('50%')
    expect(wheelDots[0].style.top).toBe('0%')
    expect(parseFloat(wheelDots[1].style.left)).toBeCloseTo(93.301, 2)
    expect(parseFloat(wheelDots[1].style.top)).toBeCloseTo(75, 2)
    expect(parseFloat(wheelDots[2].style.left)).toBeCloseTo(6.699, 2)
    expect(parseFloat(wheelDots[2].style.top)).toBeCloseTo(75, 2)
  })

  it('flags adjacent advisory, spacing failure, and near-duplicate pairs', async () => {
    const user = userEvent.setup()
    setUrlPalette(['#808080', '#818181', '#000000'], '&harmony=monochromatic&mood=balanced')
    render(<App />)
    const sidebar = await openInsights(user)

    expect(within(sidebar).getByText(/Adjacent advisory/)).toBeInTheDocument()
    expect(
      within(sidebar).getAllByText(formatContrastRatio(contrastRatio('#808080', '#818181'))).length,
    ).toBeGreaterThanOrEqual(1)
    expect(within(sidebar).queryByText(/spacing target/i)).not.toBeInTheDocument()
    expect(
      within(sidebar).getByText(/Near-duplicate warning: 1 pair below ΔE_OK 0\.020/),
    ).toBeInTheDocument()
    expect(within(sidebar).getByText(/closest #1 ↔ #2/)).toBeInTheDocument()
    // Trimmed statistics tiles stay out of the panel while the color map remains.
    expect(within(sidebar).queryByText('Hue families')).not.toBeInTheDocument()
    expect(within(sidebar).queryByText('Colors', { selector: '.insights-stat__label' })).toBeNull()
    expect(within(sidebar).getByRole('heading', { name: 'Color map', level: 3 })).toBeInTheDocument()
  })

  it('updates live via Space/undo and stays open while other palette controls are used', async () => {
    const user = userEvent.setup()
    setUrlPalette(BASE_PALETTE.slice(0, 3), '&harmony=triadic&mood=balanced')
    render(<App />)
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(21))

    const sidebar = await openInsights(user)
    expect(sidebar).toHaveFocus()
    expect(getHexes()).toEqual(BASE_PALETTE.slice(0, 3))

    const firstRowHeader = () => within(sidebar).getByRole('rowheader', { name: /#1 / }).textContent
    const beforeHeader = firstRowHeader()
    const beforeCell = within(sidebar)
      .getByRole('cell', { name: /^Swatches 1 and 2:/ })
      .getAttribute('aria-label')

    // Space is not suppressed while the sidebar has focus.
    await user.keyboard(' ')
    expect(getSidebar()).toBeInTheDocument()
    expect(sidebar).toHaveFocus()
    const generated = getHexes()
    expect(generated).not.toEqual(BASE_PALETTE.slice(0, 3))
    expect(firstRowHeader()).not.toBe(beforeHeader)
    expect(firstRowHeader()).toContain(generated[0])
    expect(
      within(sidebar).getByRole('cell', { name: /^Swatches 1 and 2:/ }).getAttribute('aria-label'),
    ).not.toBe(beforeCell)
    expect(getUrlParam('palette')).toBe(generated.map((hex) => hex.slice(1)).join('-'))

    // Ctrl+Z updates the still-open sidebar back to the previous palette.
    await user.keyboard('{Control>}z{/Control}')
    expect(getSidebar()).toBeInTheDocument()
    expect(getHexes()).toEqual(BASE_PALETTE.slice(0, 3))
    expect(firstRowHeader()).toBe(beforeHeader)
    expect(
      within(sidebar).getByRole('cell', { name: /^Swatches 1 and 2:/ }).getAttribute('aria-label'),
    ).toBe(beforeCell)

    // Palette buttons outside the sidebar stay interactive and keep it open.
    await user.click(screen.getByRole('button', { name: 'Add a color' }))
    expect(getHexes()).toHaveLength(4)
    expect(getSidebar()).toBeInTheDocument()
    expect(
      within(sidebar).getByText(
        (_, element) =>
          element?.classList.contains('insights-panel__subtitle') === true &&
          element.textContent?.endsWith('4 colors') === true,
      ),
    ).toBeInTheDocument()
    expect(within(sidebar).getAllByRole('rowheader', { name: /#\d+ #/ })).toHaveLength(4)
    expect(within(sidebar).getByRole('img', { name: /Color wheel and value scale for 4 colors/ })).toBeInTheDocument()
    expect(
      within(within(sidebar).getByRole('list', { name: 'HSV positions' })).getAllByRole('listitem'),
    ).toHaveLength(4)
  })

  it('stays open on outside clicks and picker use; Escape closes only the focused layer', async () => {
    const user = userEvent.setup()
    renderWithPalette(3)
    const trigger = screen.getByRole('button', { name: 'Palette insights' })

    // Escape while focus is inside the sidebar closes it and restores focus.
    await openInsights(user)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    // Clicking outside and focusing palette controls does not close the sidebar.
    const sidebar = await openInsights(user)
    expect(sidebar).toHaveFocus()
    await user.click(screen.getByRole('main'))
    expect(getSidebar()).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add a color' }))
    expect(getSidebar()).toBeInTheDocument()
    expect(getHexes()).toHaveLength(4)

    // A picker can open alongside the sidebar; Escape closes the picker only.
    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    expect(screen.getByRole('dialog', { name: 'Color harmony' })).toBeInTheDocument()
    expect(getSidebar()).toBeInTheDocument()
    const autoOption = within(
      screen.getByRole('radiogroup', { name: 'Color harmony' }),
    ).getByRole('radio', { name: /^Auto/ })
    expect(autoOption).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    const analogousOption = screen.getByRole('radio', { name: /^Analogous/ })
    expect(analogousOption).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Color harmony' })).not.toBeInTheDocument()
    expect(getSidebar()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toHaveFocus()

    // Opening another picker replaces the first but keeps the sidebar.
    await user.click(screen.getByRole('button', { name: 'Mood: Auto' }))
    expect(screen.getByRole('dialog', { name: 'Tone mood' })).toBeInTheDocument()
    expect(getSidebar()).toBeInTheDocument()
    await user.click(screen.getByRole('main'))
    expect(screen.queryByRole('dialog', { name: 'Tone mood' })).not.toBeInTheDocument()
    expect(getSidebar()).toBeInTheDocument()

    // Opening and cancelling the image dialog leaves the sidebar open.
    await user.click(screen.getByRole('button', { name: 'Extract colors from image' }))
    expect(screen.getByRole('dialog', { name: 'Extract colors from image' })).toBeInTheDocument()
    expect(getSidebar()).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getSidebar()).toBeInTheDocument()

    // The toolbar trigger toggles the sidebar closed.
    await user.click(trigger)
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('shrinks the stage and recalculates palette/header layout as the sidebar opens and resizes', async () => {
    const user = userEvent.setup()
    const originalWidth = window.innerWidth
    try {
      setViewportWidth(1024)
      // 15 colors in 1024px use columns when closed, but stack once the
      // 328px sidebar leaves a 696px stage.
      const colors = Array.from({ length: 15 }, (_, index) => `#${(index + 1).toString(16).padStart(6, '0').toUpperCase()}`)
      setUrlPalette(colors)
      const { container } = render(<App />)
      const app = container.querySelector('.app') as HTMLElement
      expect(app).toHaveClass('app--columns')
      expect(app.style.getPropertyValue('--sidebar-width')).toBe(`${computeSidebarWidth(1024)}px`)

      await openInsights(user)
      expect(app).toHaveClass('app--insights-open')
      expect(app).toHaveClass('app--stacked')
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('328px')
      expect(container.querySelector('.picker-row')).toBeNull()

      // Crossing into compact stage widths rearranges the header inside the stage.
      setViewportWidth(720)
      expect(getSidebar()).toBeInTheDocument()
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('320px')
      expect(app).toHaveClass('app--stacked')
      expect(container.querySelector('.picker-row')).not.toBeNull()
      expect(screen.getByRole('button', { name: 'Palette insights' })).toHaveAttribute(
        'aria-expanded',
        'true',
      )

      // Below the docking breakpoint the sidebar becomes a fixed drawer while
      // the stage keeps the full window width.
      setViewportWidth(600)
      expect(getSidebar()).toBeInTheDocument()
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('0px')
      expect(app).toHaveClass('app--stacked')
      expect(container.querySelector('.picker-row')).toBeNull()

      setViewportWidth(400)
      expect(getSidebar()).toBeInTheDocument()
      expect(container.querySelector('.picker-row')).not.toBeNull()

      // Closing the sidebar restores the original column layout.
      await user.click(screen.getByRole('button', { name: 'Close palette insights' }))
      setViewportWidth(1024)
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
      expect(app).not.toHaveClass('app--insights-open')
      expect(app).toHaveClass('app--columns')
    } finally {
      setViewportWidth(originalWidth)
    }
  })

  it('copies a Markdown report with the color map and explicit harmony coverage', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })

    const colors = generatePalette({
      swatches: Array.from({ length: 5 }, () => ({ hex: '#000000', locked: false })),
      harmony: 'triadic',
      mood: 'balanced',
      random: seededRandom(11),
    }).colors
    setUrlPalette(colors, '&harmony=triadic&mood=balanced')
    render(<App />)

    const sidebar = await openInsights(user)
    expect(within(sidebar).getByText('Triadic · Balanced · 5 colors')).toBeInTheDocument()
    // Hue families and spacing target stay in the copied report but not the panel.
    expect(within(sidebar).queryByText('Hue families')).not.toBeInTheDocument()
    expect(within(sidebar).queryByText(/spacing target/i)).not.toBeInTheDocument()
    const hsvLegendItems = within(
      within(sidebar).getByRole('list', { name: 'HSV positions' }),
    ).getAllByRole('listitem')
    expect(hsvLegendItems).toHaveLength(5)
    expect(hsvLegendItems[0]).toHaveTextContent(`Color 1 ${colors[0]}`)

    const copyButton = within(sidebar).getByRole('button', { name: 'Copy report' })
    await user.click(copyButton)

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const report = writeText.mock.calls[0][0] as string
    expect(report).toContain('# Colorslop Palette Insights')
    expect(report).toContain('Harmony: Triadic')
    expect(report).toContain('Mood: Balanced')
    expect(report).toContain(`Palette (5): ${colors.join(' ')}`)
    expect(report).toContain('## Color map (HSV)')
    expect(report).toContain(`- #1 (${colors[0]}) — Hue `)
    expect(report).toContain('## Contrast (WCAG 2.x)')
    expect(report).toContain('## Statistics')
    expect(report).toContain('- Hue family coverage (Triadic): 3 of 3 families')
    expect(report).toContain('- Spacing target (Triadic): 0.080')

    await waitFor(() =>
      expect(within(sidebar).getByRole('button', { name: 'Report copied' })).toHaveClass(
        'is-copied',
      ),
    )
    expect(within(sidebar).getByRole('status')).toHaveTextContent(
      'Insights report copied to clipboard',
    )
  })

  it('reports a copy failure without closing the sidebar', async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    })
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: vi.fn().mockReturnValue(false),
    })
    renderWithPalette(3)
    const sidebar = await openInsights(user)

    await user.click(within(sidebar).getByRole('button', { name: 'Copy report' }))

    await waitFor(() =>
      expect(within(sidebar).getByRole('button', { name: 'Copy failed' })).toHaveClass('is-failed'),
    )
    expect(within(sidebar).getByRole('status')).toHaveTextContent(
      "Couldn't copy the insights report",
    )
    expect(getSidebar()).toBeInTheDocument()
  })
})
