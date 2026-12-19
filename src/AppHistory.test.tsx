import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { HISTORY_SIDEBAR_ID } from './components/PaletteHistoryPanel'
import { HISTORY_STORAGE_KEY, STORAGE_KEY } from './config'
import { computeSidebarWidth } from './lib/layout'
import type { PaletteHistoryRecord } from './lib/paletteHistory'

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF']
const HEX_BUTTON = /^Edit color #[0-9A-F]{6}$/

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

function getHistoryTrigger(): HTMLElement {
  return screen.getByRole('button', { name: 'Palette history' })
}

function getHistoryPanel(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Palette history' })
}

function getHistoryArticles(): HTMLElement[] {
  return within(getHistoryPanel()).queryAllByRole('article')
}

function seedHistory(entries: PaletteHistoryRecord[]): void {
  window.localStorage.setItem(
    HISTORY_STORAGE_KEY,
    JSON.stringify({ version: 1, entries }),
  )
}

function readStoredHistoryEntries(): PaletteHistoryRecord[] {
  const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY)
  if (!raw) return []
  return (JSON.parse(raw) as { entries: PaletteHistoryRecord[] }).entries
}

function findArticle(colors: string[]): HTMLElement {
  const needle = colors.join(' ')
  const article = getHistoryArticles().find((node) =>
    (node.getAttribute('aria-label') ?? '').includes(needle),
  )
  if (!article) throw new Error(`No history entry found for ${needle}`)
  return article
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

describe('palette history sidebar', () => {
  it('opens as a side panel with an empty state and records generation, settings, add/remove, but not locks or undo', async () => {
    const user = userEvent.setup()
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(13))
    renderWithPalette(3)
    const app = document.querySelector('.app') as HTMLElement

    const trigger = getHistoryTrigger()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).not.toHaveAttribute('aria-controls')
    expect(app.style.getPropertyValue('--sidebar-width')).toBe(`${computeSidebarWidth(1024)}px`)

    await user.click(trigger)
    const panel = getHistoryPanel()
    expect(panel.tagName).toBe('ASIDE')
    expect(panel.id).toBe(HISTORY_SIDEBAR_ID)
    expect(panel).toHaveClass('insights-sidebar', 'history-sidebar')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveAttribute('aria-controls', HISTORY_SIDEBAR_ID)
    expect(app).toHaveClass('app--history-open')
    expect(panel.parentElement).toBe(app)
    expect(panel.previousElementSibling).toBe(document.querySelector('.stage'))
    expect(panel).toHaveFocus()
    expect(within(panel).getByRole('heading', { name: 'Palette history' })).toBeInTheDocument()
    expect(within(panel).getByText('Saved palettes appear here')).toBeInTheDocument()
    expect(within(panel).getByText('No palette history yet')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Clear all' })).toBeDisabled()
    expect(getHistoryArticles()).toHaveLength(0)

    // Generation records the committed palette and marks it Current.
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const generated = getHexes()
    let articles = getHistoryArticles()
    expect(articles).toHaveLength(1)
    const firstArticle = articles[0]
    expect(within(firstArticle).getByText('Current')).toBeInTheDocument()
    expect(within(firstArticle).getByText(generated.join(' '))).toBeInTheDocument()
    expect(within(firstArticle).getByText('Auto · Auto')).toBeInTheDocument()
    expect(within(firstArticle).getByText('Just now')).toBeInTheDocument()
    const time = firstArticle.querySelector('time')
    expect(time).toHaveAttribute('dateTime')
    expect(
      within(firstArticle).getByRole('button', { name: /^Select palette from/ }),
    ).toBeDisabled()
    expect(
      within(firstArticle).getByRole('button', { name: new RegExp(`Delete palette from .*\\(${generated.join(' ')}\\)`) }),
    ).toBeInTheDocument()
    expect(firstArticle.querySelectorAll('.history-entry__swatches span')).toHaveLength(3)
    expect(
      JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}').entries,
    ).toHaveLength(1)

    // Settings changes that regenerate colors add an entry; the panel stays open.
    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    await user.click(
      within(screen.getByRole('dialog', { name: 'Color harmony' })).getByRole('radio', {
        name: /^Triadic/,
      }),
    )
    expect(getHistoryPanel()).toBeInTheDocument()
    const afterHarmony = getHexes()
    expect(afterHarmony).not.toEqual(generated)
    articles = getHistoryArticles()
    expect(articles).toHaveLength(2)
    expect(within(articles[0]).getByText('Triadic · Auto')).toBeInTheDocument()
    expect(within(articles[0]).getByText('Current')).toBeInTheDocument()
    expect(within(articles[0]).getByText(afterHarmony.join(' '))).toBeInTheDocument()
    expect(within(articles[1]).queryByText('Current')).not.toBeInTheDocument()

    // Lock toggles never create history entries or change stored history.
    const historyStorageBeforeLock = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    await user.click(screen.getAllByRole('button', { name: /^Lock color / })[0])
    expect(getHistoryArticles()).toHaveLength(2)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyStorageBeforeLock)

    // Add/remove color are recorded.
    await user.click(screen.getByRole('button', { name: 'Add a color' }))
    const afterAdd = getHexes()
    expect(getHistoryArticles()).toHaveLength(3)
    expect(within(getHistoryArticles()[0]).getByText(afterAdd.join(' '))).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: /^Remove color / })[0])
    const afterRemove = getHexes()
    expect(getHistoryArticles()).toHaveLength(4)
    expect(within(getHistoryArticles()[0]).getByText(afterRemove.join(' '))).toBeInTheDocument()

    // Undo does not add history; the previous recorded palette becomes Current.
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHistoryArticles()).toHaveLength(4)
    expect(screen.getAllByText('Current')).toHaveLength(1)
    expect(within(findArticle(afterAdd)).getByText('Current')).toBeInTheDocument()
  })

  it('records completed hex and color-editor edits but not canceled or no-op edits', async () => {
    const user = userEvent.setup()
    renderWithPalette(3)
    await user.click(getHistoryTrigger())
    expect(getHistoryArticles()).toHaveLength(0)

    // Hex editor commit.
    await user.click(screen.getByRole('button', { name: 'Edit color #FF0000' }))
    const input = screen.getByRole('textbox', { name: 'Hex code for color 1' })
    await user.clear(input)
    await user.type(input, '#abc{Enter}')
    const afterHexEdit = getHexes()
    expect(afterHexEdit[0]).toBe('#AABBCC')
    expect(getHistoryArticles()).toHaveLength(1)
    expect(
      within(getHistoryArticles()[0]).getByText(afterHexEdit.join(' ')),
    ).toBeInTheDocument()

    // A no-op edit (selecting the current text) does not add a second entry.
    await user.click(screen.getByRole('button', { name: 'Edit color #AABBCC' }))
    await user.keyboard('{Enter}')
    expect(getHistoryArticles()).toHaveLength(1)

    // Draft edits in the color editor are not recorded until Apply.
    await user.click(screen.getByRole('button', { name: 'Open color editor for #AABBCC' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit color' })
    const hexField = within(dialog).getByRole('textbox', { name: 'Hex' })
    await user.clear(hexField)
    await user.type(hexField, '#654321{Enter}')
    expect(getHexes()[0]).toBe('#AABBCC')
    expect(getHistoryArticles()).toHaveLength(1)

    // Cancel discards the draft without recording.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getHexes()[0]).toBe('#AABBCC')
    expect(getHistoryArticles()).toHaveLength(1)

    // Applying the editor commits exactly one history entry for the final palette.
    await user.click(screen.getByRole('button', { name: 'Open color editor for #AABBCC' }))
    const reopenDialog = screen.getByRole('dialog', { name: 'Edit color' })
    const reopenHex = within(reopenDialog).getByRole('textbox', { name: 'Hex' })
    await user.clear(reopenHex)
    await user.type(reopenHex, '#654321{Enter}')
    await user.click(within(reopenDialog).getByRole('button', { name: 'Apply color' }))
    const afterEditor = getHexes()
    expect(afterEditor[0]).toBe('#654321')
    expect(getHistoryArticles()).toHaveLength(2)
    expect(
      within(getHistoryArticles()[0]).getByText(afterEditor.join(' ')),
    ).toBeInTheDocument()
    expect(within(getHistoryArticles()[0]).getByText('Current')).toBeInTheDocument()
    expect(
      within(getHistoryArticles()[0]).getByRole('button', { name: /^Select palette from/ }),
    ).toBeDisabled()

    // Undo still reverts the editor session with one step.
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(afterHexEdit)
    expect(getHistoryArticles()).toHaveLength(2)
  })

  it('does not record all-locked setting-only changes but records settings after unlocking', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    for (const hex of original) {
      await user.click(screen.getByRole('button', { name: `Lock color ${hex}` }))
    }
    await user.click(getHistoryTrigger())
    expect(getHistoryArticles()).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    await user.click(
      within(screen.getByRole('dialog', { name: 'Color harmony' })).getByRole('radio', {
        name: /^Triadic/,
      }),
    )
    expect(getHexes()).toEqual(original)
    expect(getHistoryArticles()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Unlock color #FF0000' }))
    expect(getHistoryArticles()).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Mood: Auto' }))
    await user.click(
      within(screen.getByRole('dialog', { name: 'Tone mood' })).getByRole('radio', {
        name: /^Vivid/,
      }),
    )
    const regenerated = getHexes()
    expect(regenerated).not.toEqual(original)
    expect(getHistoryArticles()).toHaveLength(1)
    expect(within(getHistoryArticles()[0]).getByText('Triadic · Vivid')).toBeInTheDocument()
    expect(within(getHistoryArticles()[0]).getByText(regenerated.join(' '))).toBeInTheDocument()
  })

  it('selects an entry, restores colors/settings, resets locks, syncs URL/storage, and undoes without duplicating history', async () => {
    const user = userEvent.setup()
    const now = Date.now()
    const entryA: PaletteHistoryRecord = {
      id: 'entry-a',
      colors: ['#AA0000', '#00AA00', '#0000AA'],
      harmony: 'triadic',
      mood: 'vivid',
      createdAt: now - 5 * 60 * 1000,
    }
    const entryB: PaletteHistoryRecord = {
      id: 'entry-b',
      colors: ['#BB0000', '#00BB00', '#0000BB'],
      harmony: 'auto',
      mood: 'auto',
      createdAt: now - 2 * 60 * 60 * 1000,
    }
    seedHistory([entryB, entryA])
    setUrlPalette(entryB.colors)
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Lock color #BB0000' }))
    await user.click(getHistoryTrigger())

    const articleB = findArticle(entryB.colors)
    const articleA = findArticle(entryA.colors)
    expect(within(articleB).getByText('Current')).toBeInTheDocument()
    expect(within(articleB).getByRole('button', { name: /^Select palette from/ })).toBeDisabled()
    expect(within(articleB).getByText('2 hr ago')).toBeInTheDocument()
    expect(within(articleA).getByText('5 min ago')).toBeInTheDocument()
    expect(articleA.querySelector('time')).toHaveAttribute(
      'dateTime',
      new Date(entryA.createdAt).toISOString(),
    )
    expect(within(articleA).getByText('Triadic · Vivid')).toBeInTheDocument()
    const selectA = within(articleA).getByRole('button', { name: /^Select palette from/ })
    expect(selectA).toBeEnabled()

    await user.click(selectA)
    expect(getHistoryPanel()).toBeInTheDocument()
    expect(getHexes()).toEqual(entryA.colors)
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Vivid' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Unlock color/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: /^Lock color/ })).toHaveLength(3)
    expect(getUrlParam('palette')).toBe(entryA.colors.map((hex) => hex.slice(1)).join('-'))
    expect(getUrlParam('harmony')).toBe('triadic')
    expect(getUrlParam('mood')).toBe('vivid')
    const storedPalette = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')
    expect(storedPalette.colors).toEqual(entryA.colors)
    expect(storedPalette.locked).toEqual([false, false, false])
    expect(storedPalette.harmony).toBe('triadic')
    expect(storedPalette.mood).toBe('vivid')

    // Selecting does not add a duplicate history entry; A becomes Current.
    expect(getHistoryArticles()).toHaveLength(2)
    expect(readStoredHistoryEntries()).toHaveLength(2)
    expect(within(findArticle(entryA.colors)).getByText('Current')).toBeInTheDocument()
    expect(within(findArticle(entryB.colors)).queryByText('Current')).not.toBeInTheDocument()
    expect(
      within(findArticle(entryB.colors)).getByRole('button', { name: /^Select palette from/ }),
    ).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()

    // Undo restores the prior palette, settings, and its locks; history is unchanged.
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(entryB.colors)
    expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Auto' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock color #BB0000' })).toBeInTheDocument()
    expect(getUrlParam('palette')).toBe(entryB.colors.map((hex) => hex.slice(1)).join('-'))
    expect(getHistoryArticles()).toHaveLength(2)
    expect(within(findArticle(entryB.colors)).getByText('Current')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('deletes current or other entries without affecting palette/undo, and clears all only after confirmation', async () => {
    const user = userEvent.setup()
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(23))
    const original = renderWithPalette(3)
    await user.click(getHistoryTrigger())

    // Generate one palette, then delete its Current entry.
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const generated = getHexes()
    expect(getHistoryArticles()).toHaveLength(1)
    expect(getHistoryArticles()[0].querySelectorAll('.history-entry__swatches span')).toHaveLength(3)

    await user.click(
      within(getHistoryArticles()[0]).getByRole('button', { name: /^Delete palette from/ }),
    )
    expect(getHistoryArticles()).toHaveLength(0)
    expect(within(getHistoryPanel()).getByText('No palette history yet')).toBeInTheDocument()
    expect(getHexes()).toEqual(generated)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()

    // Undo still works even though the current entry was deleted.
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(readStoredHistoryEntries()).toHaveLength(0)

    // Generate two entries, then clear with confirmation.
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const paletteOne = getHexes()
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const paletteTwo = getHexes()
    expect(getHistoryArticles()).toHaveLength(2)
    expect(within(getHistoryPanel()).getByRole('button', { name: 'Clear all' })).toBeEnabled()

    await user.click(within(getHistoryPanel()).getByRole('button', { name: 'Clear all' }))
    expect(within(getHistoryPanel()).getByText(/Clear all 2 saved palettes\?/)).toBeInTheDocument()
    expect(getHistoryArticles()).toHaveLength(2)

    await user.click(within(getHistoryPanel()).getByRole('button', { name: 'Cancel' }))
    expect(within(getHistoryPanel()).queryByText(/Clear all 2 saved palettes\?/)).toBeNull()
    expect(getHistoryArticles()).toHaveLength(2)

    await user.click(within(getHistoryPanel()).getByRole('button', { name: 'Clear all' }))
    await user.click(within(getHistoryPanel()).getByRole('button', { name: 'Clear all' }))
    expect(within(getHistoryPanel()).queryByText(/Clear all 2 saved palettes\?/)).toBeNull()
    expect(getHistoryArticles()).toHaveLength(0)
    expect(within(getHistoryPanel()).getByText('No palette history yet')).toBeInTheDocument()
    expect(within(getHistoryPanel()).getByRole('button', { name: 'Clear all' })).toBeDisabled()
    expect(readStoredHistoryEntries()).toEqual([])
    expect(getHexes()).toEqual(paletteTwo)
    expect(paletteTwo).not.toEqual(paletteOne)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()

    // Undo stack still has both generations.
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(paletteOne)
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
  })

  it('persists across reload, marks the matching entry Current, and tolerates corrupt storage', async () => {
    const user = userEvent.setup()
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(41))
    setUrlPalette(BASE_PALETTE.slice(0, 3))
    const { unmount } = render(<App />)

    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const generated = getHexes()
    expect(readStoredHistoryEntries()).toHaveLength(1)
    unmount()

    const second = render(<App />)
    await user.click(getHistoryTrigger())
    const restoredArticles = getHistoryArticles()
    expect(restoredArticles).toHaveLength(1)
    expect(within(restoredArticles[0]).getByText(generated.join(' '))).toBeInTheDocument()
    expect(within(restoredArticles[0]).getByText('Current')).toBeInTheDocument()

    // Corrupt storage is ignored safely and shows the empty state.
    window.localStorage.setItem(HISTORY_STORAGE_KEY, '{corrupt')
    second.unmount()
    render(<App />)
    await user.click(getHistoryTrigger())
    expect(getHistoryArticles()).toHaveLength(0)
    expect(within(getHistoryPanel()).getByText('No palette history yet')).toBeInTheDocument()
  })

  it('records adjustment Apply sessions and stays exposed as the single right sidebar', async () => {
    const user = userEvent.setup()
    renderWithPalette(3)

    // Pending adjustment previews/Resets/Cancel do not touch history.
    await user.click(screen.getByRole('button', { name: 'Palette adjustments' }))
    fireEvent.change(screen.getByRole('slider', { name: 'Hue' }), { target: { value: '45' } })
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(getHistoryTrigger())
    expect(getHistoryArticles()).toHaveLength(0)

    // Applying adjustments records one entry.
    await user.click(screen.getByRole('button', { name: 'Palette adjustments' }))
    fireEvent.change(screen.getByRole('slider', { name: 'Hue' }), { target: { value: '45' } })
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    const adjusted = getHexes()
    expect(readStoredHistoryEntries()).toHaveLength(1)
    expect(readStoredHistoryEntries()[0].colors).toEqual(adjusted)

    // Opening history swaps the single right sidebar; adjustments preview is canceled.
    fireEvent.change(screen.getByRole('slider', { name: 'Hue' }), { target: { value: '20' } })
    await user.click(getHistoryTrigger())
    expect(screen.queryByRole('complementary', { name: 'Palette adjustments' })).toBeNull()
    expect(getHistoryPanel()).toBeInTheDocument()
    expect(getHexes()).toEqual(adjusted)
    expect(getHistoryArticles()).toHaveLength(1)
    const app = document.querySelector('.app') as HTMLElement
    expect(app).toHaveClass('app--history-open')
    expect(app).not.toHaveClass('app--adjustments-open')

    await user.click(screen.getByRole('button', { name: 'Palette insights' }))
    expect(screen.queryByRole('complementary', { name: 'Palette history' })).toBeNull()
    expect(screen.getByRole('complementary', { name: 'Palette insights' })).toBeInTheDocument()
    expect(app).toHaveClass('app--insights-open')
    expect(app).not.toHaveClass('app--history-open')
  })

  it('closes with Escape, close button, and toolbar toggle while returning focus to its trigger', async () => {
    const user = userEvent.setup()
    renderWithPalette(3)
    const trigger = getHistoryTrigger()

    await user.click(trigger)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('complementary', { name: 'Palette history' })).toBeNull()
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    await user.click(trigger)
    await user.click(
      within(getHistoryPanel()).getByRole('button', { name: 'Close palette history' }),
    )
    expect(screen.queryByRole('complementary', { name: 'Palette history' })).toBeNull()
    expect(trigger).toHaveFocus()

    // Pointer toggle closes without trapping focus, and the panel stays open across palette clicks.
    await user.click(trigger)
    await user.click(screen.getByRole('main'))
    expect(getHistoryPanel()).toBeInTheDocument()
    await user.click(trigger)
    expect(screen.queryByRole('complementary', { name: 'Palette history' })).toBeNull()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('shrinks the stage and recalcs layout while open', async () => {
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

      await user.click(getHistoryTrigger())
      expect(app).toHaveClass('app--history-open')
      expect(app).toHaveClass('app--stacked')
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('328px')
      expect(container.querySelector('.picker-row')).toBeNull()

      setViewportWidth(720)
      expect(getHistoryPanel()).toBeInTheDocument()
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('320px')
      expect(container.querySelector('.picker-row')).not.toBeNull()

      setViewportWidth(600)
      expect(getHistoryPanel()).toBeInTheDocument()
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('0px')

      await user.click(
        within(getHistoryPanel()).getByRole('button', { name: 'Close palette history' }),
      )
      setViewportWidth(1024)
      expect(screen.queryByRole('complementary', { name: 'Palette history' })).toBeNull()
      expect(app).not.toHaveClass('app--history-open')
      expect(app).toHaveClass('app--columns')
    } finally {
      act(() => {
        setViewportWidth(originalWidth)
      })
    }
  })
})
