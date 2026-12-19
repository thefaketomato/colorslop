import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import { FAVORITES_SIDEBAR_ID } from './components/PaletteFavoritesPanel'
import {
  FAVORITES_STORAGE_KEY,
  HISTORY_STORAGE_KEY,
  STORAGE_KEY,
} from './config'
import type { FavoritePalette } from './lib/favorites'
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

function getFavoritesTrigger(): HTMLElement {
  return screen.getByRole('button', { name: 'Palette favorites' })
}

function getFavoritesPanel(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Palette favorites' })
}

function getFavoriteArticles(): HTMLElement[] {
  return within(getFavoritesPanel()).queryAllByRole('article')
}

function findFavoriteArticle(name: string): HTMLElement {
  const article = getFavoriteArticles().find((node) =>
    (node.getAttribute('aria-label') ?? '').startsWith(`Favorite ${name}:`),
  )
  if (!article) throw new Error(`No favorite article found for ${name}`)
  return article
}

function seedFavorites(entries: FavoritePalette[]): void {
  window.localStorage.setItem(
    FAVORITES_STORAGE_KEY,
    JSON.stringify({ version: 1, entries }),
  )
}

function readStoredFavorites(): FavoritePalette[] {
  const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY)
  if (!raw) return []
  return (JSON.parse(raw) as { entries: FavoritePalette[] }).entries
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

describe('palette favorites sidebar', () => {
  it('opens as a side panel with an empty state and saves the current palette with optional name and tags', async () => {
    const user = userEvent.setup()
    renderWithPalette(3)
    const paletteBefore = window.localStorage.getItem(STORAGE_KEY)
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    const app = document.querySelector('.app') as HTMLElement

    const trigger = getFavoritesTrigger()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).not.toHaveAttribute('aria-controls')
    expect(app.style.getPropertyValue('--sidebar-width')).toBe(`${computeSidebarWidth(1024)}px`)

    await user.click(trigger)
    const panel = getFavoritesPanel()
    expect(panel.tagName).toBe('ASIDE')
    expect(panel.id).toBe(FAVORITES_SIDEBAR_ID)
    expect(panel).toHaveClass('insights-sidebar', 'favorites-sidebar')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveAttribute('aria-controls', FAVORITES_SIDEBAR_ID)
    expect(app).toHaveClass('app--favorites-open')
    expect(panel.parentElement).toBe(app)
    expect(panel.previousElementSibling).toBe(document.querySelector('.stage'))
    expect(panel).toHaveFocus()
    expect(within(panel).getByRole('heading', { name: 'Palette favorites' })).toBeInTheDocument()
    expect(within(panel).getByText('Saved palettes appear here')).toBeInTheDocument()
    expect(within(panel).getByText('No favorites yet')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Export' })).toBeDisabled()
    expect(within(panel).queryByRole('searchbox', { name: 'Search favorites' })).toBeNull()

    // Save with optional name and comma-separated tags (deduped case-insensitively).
    await user.type(within(panel).getByLabelText(/Name/), 'Sunset trio')
    await user.type(within(panel).getByLabelText(/Tags/), 'Warm, evening, warm')
    await user.click(within(panel).getByRole('button', { name: 'Save to favorites' }))

    expect(within(panel).getByText('Current palette is saved')).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Save to favorites' })).toBeNull()
    expect(within(panel).getByRole('button', { name: 'Remove' })).toBeInTheDocument()
    expect(within(panel).getByRole('searchbox', { name: 'Search favorites' })).toBeInTheDocument()

    const article = findFavoriteArticle('Sunset trio')
    expect(within(article).getByText('Current')).toBeInTheDocument()
    expect(within(article).getByText(BASE_PALETTE.slice(0, 3).join(' '))).toBeInTheDocument()
    expect(within(article).getByText('Auto · Auto')).toBeInTheDocument()
    const tags = within(article).getByRole('list')
    expect(within(tags).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Warm',
      'evening',
    ])
    expect(within(article).getByRole('button', { name: 'Restore' })).toBeDisabled()
    expect(within(article).getByRole('button', { name: 'Rename' })).toBeEnabled()
    expect(
      within(article).getByRole('button', { name: /^Delete favorite Sunset trio/ }),
    ).toBeInTheDocument()

    // Saving a favorite is separate from palette/history storage and undo.
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(paletteBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    const stored = readStoredFavorites()
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({
      name: 'Sunset trio',
      tags: ['Warm', 'evening'],
      colors: BASE_PALETTE.slice(0, 3),
      harmony: 'auto',
      mood: 'auto',
    })

    // Change the palette and save a second, unnamed favorite.
    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    await user.click(
      within(screen.getByRole('dialog', { name: 'Color harmony' })).getByRole('radio', {
        name: /^Triadic/,
      }),
    )
    const secondColors = getHexes()
    expect(secondColors).not.toEqual(BASE_PALETTE.slice(0, 3))
    await user.click(within(panel).getByRole('button', { name: 'Save to favorites' }))
    const secondArticle = findFavoriteArticle('Untitled palette')
    expect(within(secondArticle).getByText('Triadic · Auto')).toBeInTheDocument()
    expect(within(secondArticle).getByText(secondColors.join(' '))).toBeInTheDocument()
    expect(getFavoriteArticles().map((node) => node.getAttribute('aria-label'))).toEqual([
      expect.stringContaining('Favorite Untitled palette:'),
      expect.stringContaining('Favorite Sunset trio:'),
    ])
    expect(readStoredFavorites()).toHaveLength(2)

    // Removing the current favorite leaves the palette and undo untouched.
    await user.click(within(panel).getByRole('button', { name: 'Remove' }))
    expect(within(panel).queryByText('Current palette is saved')).toBeNull()
    expect(within(panel).getByRole('button', { name: 'Save to favorites' })).toBeInTheDocument()
    expect(getFavoriteArticles()).toHaveLength(1)
    expect(getHexes()).toEqual(secondColors)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()
    expect(readStoredFavorites().map((entry) => entry.name)).toEqual(['Sunset trio'])
  })

  it('filters by name/tags/hex, renames/cancels inline, and deletes favorites without touching the palette or undo', async () => {
    const user = userEvent.setup()
    const now = Date.now()
    const entries: FavoritePalette[] = [
      {
        id: 'ocean',
        name: 'Ocean calm',
        tags: ['cool', 'blue'],
        colors: ['#003366', '#3399FF', '#CCEEFF'],
        harmony: 'auto',
        mood: 'soft',
        createdAt: now - 1000,
      },
      {
        id: 'sunset',
        name: 'Sunset trio',
        tags: ['warm', 'evening'],
        colors: BASE_PALETTE.slice(0, 3),
        harmony: 'triadic',
        mood: 'vivid',
        createdAt: now - 5000,
      },
    ]
    seedFavorites(entries)
    setUrlPalette(BASE_PALETTE.slice(0, 3), '&harmony=auto&mood=auto')
    render(<App />)
    await user.click(getFavoritesTrigger())
    const panel = getFavoritesPanel()
    const search = within(panel).getByRole('searchbox', { name: 'Search favorites' })
    expect(getFavoriteArticles()).toHaveLength(2)

    // Search by name, tag, hex, and no-match state.
    await user.type(search, 'ocean')
    expect(getFavoriteArticles()).toHaveLength(1)
    expect(findFavoriteArticle('Ocean calm')).toBeInTheDocument()
    expect(within(panel).getByText('1 of 2 shown')).toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'evening')
    expect(getFavoriteArticles()).toHaveLength(1)
    expect(findFavoriteArticle('Sunset trio')).toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'ff0000')
    expect(getFavoriteArticles()).toHaveLength(1)
    expect(findFavoriteArticle('Sunset trio')).toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'warm ocean')
    expect(within(panel).getByText('No favorites match')).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Clear search' }))
    expect(getFavoriteArticles()).toHaveLength(2)

    // Rename with tags; Cancel preserves the original.
    const sunset = findFavoriteArticle('Sunset trio')
    await user.click(within(sunset).getByRole('button', { name: 'Rename' }))
    let nameInput = screen.getByLabelText(/Edit name/)
    await user.clear(nameInput)
    await user.type(nameInput, 'Desert dusk')
    let tagsInput = screen.getByLabelText(/Edit tags/)
    await user.clear(tagsInput)
    await user.type(tagsInput, 'warm, sand')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(within(findFavoriteArticle('Sunset trio')).getByText('warm')).toBeInTheDocument()

    // Save the rename.
    await user.click(
      within(findFavoriteArticle('Sunset trio')).getByRole('button', { name: 'Rename' }),
    )
    nameInput = screen.getByLabelText(/Edit name/)
    await user.clear(nameInput)
    await user.type(nameInput, 'Desert dusk')
    tagsInput = screen.getByLabelText(/Edit tags/)
    await user.clear(tagsInput)
    await user.type(tagsInput, 'warm, sand')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const renamed = findFavoriteArticle('Desert dusk')
    expect(within(renamed).getByRole('list')).toHaveTextContent('sand')
    expect(readStoredFavorites().find((entry) => entry.id === 'sunset')?.name).toBe(
      'Desert dusk',
    )

    // Deleting a non-current favorite leaves palette and undo unchanged.
    const paletteBefore = window.localStorage.getItem(STORAGE_KEY)
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    await user.click(
      within(findFavoriteArticle('Ocean calm')).getByRole('button', {
        name: /^Delete favorite Ocean calm/,
      }),
    )
    expect(getFavoriteArticles()).toHaveLength(1)
    expect(getHexes()).toEqual(BASE_PALETTE.slice(0, 3))
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(paletteBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    // Delete the remaining (current) favorite: the palette stays active.
    await user.click(
      within(findFavoriteArticle('Desert dusk')).getByRole('button', {
        name: /^Delete favorite Desert dusk/,
      }),
    )
    expect(getFavoriteArticles()).toHaveLength(0)
    expect(within(panel).getByText('No favorites yet')).toBeInTheDocument()
    expect(getHexes()).toEqual(BASE_PALETTE.slice(0, 3))
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(readStoredFavorites()).toEqual([])
  })

  it('restores a favorite with locks reset, settings/URL/storage sync, history record, and single-step undo', async () => {
    const user = userEvent.setup()
    const now = Date.now()
    const favA: FavoritePalette = {
      id: 'fav-a',
      name: 'Triadic vivid',
      tags: ['bold'],
      colors: ['#AA0000', '#00AA00', '#0000AA'],
      harmony: 'triadic',
      mood: 'vivid',
      createdAt: now - 2000,
    }
    const favB: FavoritePalette = {
      id: 'fav-b',
      name: 'Current blue',
      tags: [],
      colors: ['#BB0000', '#00BB00', '#0000BB'],
      harmony: 'auto',
      mood: 'auto',
      createdAt: now - 1000,
    }
    seedFavorites([favB, favA])
    setUrlPalette(favB.colors)
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Lock color #BB0000' }))
    await user.click(getFavoritesTrigger())

    expect(within(findFavoriteArticle('Current blue')).getByText('Current')).toBeInTheDocument()
    expect(
      within(findFavoriteArticle('Current blue')).getByRole('button', { name: 'Restore' }),
    ).toBeDisabled()
    expect(
      within(findFavoriteArticle('Triadic vivid')).getByRole('button', { name: 'Restore' }),
    ).toBeEnabled()

    await user.click(
      within(findFavoriteArticle('Triadic vivid')).getByRole('button', { name: 'Restore' }),
    )
    expect(getFavoritesPanel()).toBeInTheDocument()
    expect(getHexes()).toEqual(favA.colors)
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Vivid' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Unlock color/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: /^Lock color/ })).toHaveLength(3)
    expect(getUrlParam('palette')).toBe('AA0000-00AA00-0000AA')
    expect(getUrlParam('harmony')).toBe('triadic')
    expect(getUrlParam('mood')).toBe('vivid')
    const storedPalette = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')
    expect(storedPalette.colors).toEqual(favA.colors)
    expect(storedPalette.locked).toEqual([false, false, false])
    expect(storedPalette.harmony).toBe('triadic')
    expect(storedPalette.mood).toBe('vivid')
    expect(readStoredFavorites()).toHaveLength(2)

    // Restoring is a committed palette state: it records one durable history entry.
    const history = JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}')
    expect(history.entries).toHaveLength(1)
    expect(history.entries[0].colors).toEqual(favA.colors)
    expect(history.entries[0].harmony).toBe('triadic')
    expect(within(findFavoriteArticle('Triadic vivid')).getByText('Current')).toBeInTheDocument()
    expect(
      within(findFavoriteArticle('Triadic vivid')).getByRole('button', { name: 'Restore' }),
    ).toBeDisabled()
    expect(
      within(findFavoriteArticle('Current blue')).getByRole('button', { name: 'Restore' }),
    ).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()

    // Undo restores the prior palette, settings, and snapshot lock.
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(favB.colors)
    expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Auto' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock color #BB0000' })).toBeInTheDocument()
    expect(getUrlParam('palette')).toBe('BB0000-00BB00-0000BB')
    expect(within(findFavoriteArticle('Current blue')).getByText('Current')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(readStoredFavorites()).toHaveLength(2)
  })

  it('persists favorites across reloads, tolerates corrupt storage, and imports JSON files', async () => {
    const user = userEvent.setup()
    setUrlPalette(BASE_PALETTE.slice(0, 3))
    const first = render(<App />)
    await user.click(getFavoritesTrigger())
    await user.type(screen.getByLabelText(/Name/), 'Brand core')
    await user.type(screen.getByLabelText(/Tags/), 'brand')
    await user.click(screen.getByRole('button', { name: 'Save to favorites' }))
    expect(readStoredFavorites()).toHaveLength(1)
    first.unmount()

    const second = render(<App />)
    await user.click(getFavoritesTrigger())
    expect(findFavoriteArticle('Brand core')).toBeInTheDocument()
    expect(within(getFavoritesPanel()).getByText('Current palette is saved')).toBeInTheDocument()

    // Import valid JSON into the open panel.
    const importPayload = JSON.stringify({
      version: 1,
      entries: [
        {
          id: 'imported',
          name: 'Imported palette',
          tags: ['imported', 'cool'],
          colors: ['#123456', '#ABCDEF'],
          harmony: 'analogous',
          mood: 'soft',
          createdAt: 123456,
        },
      ],
    })
    const file = new File([importPayload], 'favorites.json', { type: 'application/json' })
    fireEvent.change(screen.getByLabelText('Import favorites file'), {
      target: { files: [file] },
    })
    await waitFor(() => expect(findFavoriteArticle('Imported palette')).toBeInTheDocument())
    expect(readStoredFavorites()).toHaveLength(2)
    expect(within(getFavoritesPanel()).getByText('2 favorites saved locally')).toBeInTheDocument()

    // Corrupt stored favorites reset to the empty state safely.
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, '{corrupt')
    second.unmount()
    render(<App />)
    await user.click(getFavoritesTrigger())
    expect(within(getFavoritesPanel()).getByText('No favorites yet')).toBeInTheDocument()
  })

  it('closes with Escape/close/toggle, swaps with the single right sidebar, and recalculates layout width', async () => {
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

      await user.click(getFavoritesTrigger())
      expect(app).toHaveClass('app--favorites-open', 'app--stacked')
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('328px')
      expect(container.querySelector('.picker-row')).toBeNull()

      setViewportWidth(720)
      expect(getFavoritesPanel()).toBeInTheDocument()
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('320px')
      expect(container.querySelector('.picker-row')).not.toBeNull()

      setViewportWidth(600)
      expect(app.style.getPropertyValue('--sidebar-width')).toBe('0px')

      // Close returns focus to the toolbar trigger.
      await user.click(
        within(getFavoritesPanel()).getByRole('button', { name: 'Close palette favorites' }),
      )
      expect(screen.queryByRole('complementary', { name: 'Palette favorites' })).toBeNull()
      expect(getFavoritesTrigger()).toHaveFocus()
      expect(app).not.toHaveClass('app--favorites-open')

      // Escape closes and restores focus.
      await user.click(getFavoritesTrigger())
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('complementary', { name: 'Palette favorites' })).toBeNull()
      expect(getFavoritesTrigger()).toHaveFocus()

      // Switching between favorites and insights keeps only one right sidebar.
      await user.click(getFavoritesTrigger())
      await user.click(screen.getByRole('button', { name: 'Palette insights' }))
      expect(screen.queryByRole('complementary', { name: 'Palette favorites' })).toBeNull()
      expect(screen.getByRole('complementary', { name: 'Palette insights' })).toBeInTheDocument()
      expect(app).toHaveClass('app--insights-open')
      expect(app).not.toHaveClass('app--favorites-open')

      await user.click(getFavoritesTrigger())
      expect(screen.queryByRole('complementary', { name: 'Palette insights' })).toBeNull()
      expect(getFavoritesPanel()).toBeInTheDocument()
      await user.click(getFavoritesTrigger())
      expect(screen.queryByRole('complementary', { name: 'Palette favorites' })).toBeNull()

      setViewportWidth(1024)
      expect(app).toHaveClass('app--columns')
    } finally {
      act(() => setViewportWidth(originalWidth))
    }
  })
})
