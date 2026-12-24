import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { FAVORITES_STORAGE_KEY, HISTORY_STORAGE_KEY, STORAGE_KEY } from './config'
import type { FavoritePalette } from './lib/favorites'
import type { PaletteHistoryRecord } from './lib/paletteHistory'

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF']
const HEX_BUTTON = /^Edit color #[0-9A-F]{6}$/

function setUrlPalette(colors = BASE_PALETTE): void {
  const token = colors.map((hex) => hex.slice(1)).join('-')
  window.history.replaceState(null, '', `/?palette=${token}`)
}

function getHexes(): string[] {
  return screen
    .getAllByRole('button', { name: HEX_BUTTON })
    .map((button) => button.textContent ?? '')
}

function dispatchStorageEvent(
  key: string | null,
  newValue: string | null,
  storageArea: Storage = window.localStorage,
): void {
  window.dispatchEvent(
    new StorageEvent('storage', {
      key,
      newValue,
      storageArea,
    }),
  )
}

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
})

describe('cross-tab palette sync', () => {
  it('adopts another tab’s palette, locks, settings, and anchor without write-back or local undo history', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    // Create a local undo entry that sync should clear.
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeEnabled()

    const external = {
      version: 1,
      colors: ['#112233', '#445566', '#778899', '#ABCDEF'],
      locked: [true, false, true, false],
      harmony: 'analogous',
      mood: 'soft',
      anchorIndex: 2,
    }
    const payload = JSON.stringify(external)
    window.localStorage.setItem(STORAGE_KEY, payload)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    act(() => {
      dispatchStorageEvent(STORAGE_KEY, payload)
    })

    expect(getHexes()).toEqual(external.colors)
    expect(screen.getByRole('button', { name: 'Unlock color #112233' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Lock color #445566' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('button', { name: 'Unlock color #778899' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Harmony: Analogous' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Soft' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Redo last change' })).toBeDisabled()

    const params = new URLSearchParams(window.location.search)
    expect(params.get('palette')).toBe('112233-445566-778899-ABCDEF')
    expect(params.get('harmony')).toBe('analogous')
    expect(params.get('mood')).toBe('soft')
    expect(params.get('anchor')).toBe('3')

    // Adopting the external snapshot must not echo it back to storage.
    expect(setItem).not.toHaveBeenCalledWith(STORAGE_KEY, expect.anything())
    setItem.mockRestore()
  })

  it('ignores unrelated, duplicate, malformed, and session-storage events without writing', () => {
    setUrlPalette()
    render(<App />)
    const currentPayload = window.localStorage.getItem(STORAGE_KEY)
    expect(currentPayload).not.toBeNull()
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    act(() => {
      dispatchStorageEvent(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          colors: ['#111111', '#222222'],
          locked: [false, false],
          harmony: 'auto',
          mood: 'auto',
          anchorIndex: null,
        }),
        window.sessionStorage,
      )
      dispatchStorageEvent('unrelated-key', 'value')
      dispatchStorageEvent(STORAGE_KEY, currentPayload)
    })
    expect(getHexes()).toEqual(BASE_PALETTE)
    expect(setItem).not.toHaveBeenCalledWith(STORAGE_KEY, expect.anything())

    window.localStorage.setItem(STORAGE_KEY, '{broken')
    setItem.mockClear()
    act(() => {
      dispatchStorageEvent(STORAGE_KEY, '{broken')
    })
    expect(getHexes()).toEqual(BASE_PALETTE)
    expect(setItem).not.toHaveBeenCalledWith(STORAGE_KEY, expect.anything())
    setItem.mockRestore()
  })
})

describe('cross-tab history and favorites sync', () => {
  it('updates the open History sidebar from a history storage event without write-back', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Palette history' }))
    const panel = screen.getByRole('complementary', { name: 'Palette history' })
    expect(within(panel).getByText('No palette history yet')).toBeInTheDocument()

    const entries: PaletteHistoryRecord[] = [
      {
        id: 'external-history',
        colors: ['#112233', '#445566'],
        harmony: 'triadic',
        mood: 'vivid',
        createdAt: 1_700_000_000_000,
      },
    ]
    const payload = JSON.stringify({ version: 1, entries })
    window.localStorage.setItem(HISTORY_STORAGE_KEY, payload)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    act(() => {
      dispatchStorageEvent(HISTORY_STORAGE_KEY, payload)
    })

    expect(within(panel).getByText('#112233 #445566')).toBeInTheDocument()
    expect(within(panel).getByText('1 saved palette · newest first')).toBeInTheDocument()
    expect(setItem).not.toHaveBeenCalledWith(HISTORY_STORAGE_KEY, expect.anything())
    setItem.mockRestore()
  })

  it('updates the open Favorites sidebar and tags visibility from a favorites storage event', async () => {
    const user = userEvent.setup()
    setUrlPalette()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Palette favorites' }))
    const panel = screen.getByRole('complementary', { name: 'Palette favorites' })
    expect(within(panel).getByText('No favorites yet')).toBeInTheDocument()

    const favorites: FavoritePalette[] = [
      {
        id: 'external-favorite',
        name: 'Synced palette',
        tags: ['shared'],
        colors: ['#ABCDEF', '#123456'],
        harmony: 'analogous',
        mood: 'soft',
        createdAt: 1_700_000_000_000,
      },
    ]
    const payload = JSON.stringify({ version: 1, entries: favorites })
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, payload)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    act(() => {
      dispatchStorageEvent(FAVORITES_STORAGE_KEY, payload)
    })

    expect(within(panel).getByText('Synced palette')).toBeInTheDocument()
    expect(within(panel).getByText('#ABCDEF #123456')).toBeInTheDocument()
    expect(within(panel).getByText('1 favorite saved locally')).toBeInTheDocument()
    expect(getHexes()).toEqual(BASE_PALETTE)
    expect(setItem).not.toHaveBeenCalledWith(FAVORITES_STORAGE_KEY, expect.anything())
    setItem.mockRestore()
  })
})
