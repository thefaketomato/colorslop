import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import {
  FAVORITES_STORAGE_KEY,
  HISTORY_STORAGE_KEY,
  STORAGE_KEY,
} from './config'
import type { FavoritePalette } from './lib/favorites'
import type { PaletteHistoryRecord } from './lib/paletteHistory'

vi.mock('./lib/paletteCardPng', () => ({
  renderPaletteCardPng: vi.fn(
    async () => new Blob(['fake-png'], { type: 'image/png' }),
  ),
}))

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF']
const HEX_BUTTON = /^Edit color #[0-9A-F]{6}$/

const EXISTING_FAVORITE: FavoritePalette = {
  id: 'fav-existing',
  name: 'Existing warm',
  tags: ['warm'],
  colors: ['#AA0000', '#00AA00'],
  harmony: 'triadic',
  mood: 'vivid',
  createdAt: 1000,
}

const IMPORTED_FAVORITE: FavoritePalette = {
  id: 'fav-new',
  name: 'Imported ocean',
  tags: ['cool'],
  colors: ['#112233', '#445566'],
  harmony: 'analogous',
  mood: 'soft',
  createdAt: 2000,
}

const DUPLICATE_FAVORITE: FavoritePalette = {
  ...IMPORTED_FAVORITE,
  id: 'fav-dup-palette',
  name: 'Same palette another id',
  createdAt: 1500,
}

const EXISTING_HISTORY: PaletteHistoryRecord = {
  id: 'hist-existing',
  colors: ['#BB0000', '#00BB00'],
  harmony: 'auto',
  mood: 'auto',
  createdAt: 1000,
}

const IMPORTED_HISTORY: PaletteHistoryRecord = {
  id: 'hist-new',
  colors: ['#123456', '#654321'],
  harmony: 'triadic',
  mood: 'soft',
  createdAt: 2000,
}

const IMPORTED_PALETTE = {
  version: 1,
  colors: ['#112233', '#445566', '#778899'],
  harmony: 'analogous',
  mood: 'soft',
  anchor: 3,
}

interface DownloadRecord {
  filename: string
  href: string
  blob: Blob | null
  type: string
}

let downloads: DownloadRecord[] = []
let currentBlob: Blob | null = null
let objectUrlCount = 0
let originalCreateObjectURL: PropertyDescriptor | undefined
let originalRevokeObjectURL: PropertyDescriptor | undefined

function setUrlPalette(extra = ''): void {
  const token = BASE_PALETTE.map((hex) => hex.slice(1)).join('-')
  window.history.replaceState(
    null,
    '',
    `/?palette=${token}&harmony=triadic&mood=vivid&anchor=2${extra}`,
  )
}

function seedLibraries(): void {
  window.localStorage.setItem(
    FAVORITES_STORAGE_KEY,
    JSON.stringify({ version: 1, entries: [EXISTING_FAVORITE] }),
  )
  window.localStorage.setItem(
    HISTORY_STORAGE_KEY,
    JSON.stringify({ version: 1, entries: [EXISTING_HISTORY] }),
  )
}

function renderApp({ withLibraries = true } = {}): void {
  setUrlPalette()
  if (withLibraries) seedLibraries()
  render(<App />)
}

function getHexes(): string[] {
  return screen
    .getAllByRole('button', { name: HEX_BUTTON })
    .map((button) => button.textContent ?? '')
}

function getDialog(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Export & import' })
}

function getStatus(): HTMLElement {
  return within(getDialog()).getByRole('status')
}

function mockClipboard(ok = true) {
  const writeText = ok
    ? vi.fn().mockResolvedValue(undefined)
    : vi.fn().mockRejectedValue(new Error('denied'))
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
  return writeText
}

function blobText(blob: Blob | null): Promise<string> {
  if (!blob) return Promise.resolve('')
  if (typeof blob.text === 'function') return blob.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsText(blob)
  })
}

async function uploadImportJson(user: ReturnType<typeof userEvent.setup>, raw: string, name = 'import.json') {
  const input = screen.getByLabelText('Import JSON file') as HTMLInputElement
  const file = new File([raw], name, { type: 'application/json' })
  await user.upload(input, file)
}

beforeEach(() => {
  downloads = []
  currentBlob = null
  objectUrlCount = 0
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
  originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
  originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn((blob: Blob) => {
      currentBlob = blob
      objectUrlCount += 1
      return `blob:mock-${objectUrlCount}`
    }),
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({
      filename: this.download,
      href: this.href,
      blob: currentBlob,
      type: currentBlob?.type ?? '',
    })
  })
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(document, 'execCommand')
  vi.restoreAllMocks()
  if (originalCreateObjectURL) {
    Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL)
  } else {
    Reflect.deleteProperty(URL, 'createObjectURL')
  }
  if (originalRevokeObjectURL) {
    Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL)
  } else {
    Reflect.deleteProperty(URL, 'revokeObjectURL')
  }
})

describe('export dialog', () => {
  it('opens from the toolbar, defaults to palette JSON, and closes with focus return', async () => {
    const user = userEvent.setup()
    renderApp({ withLibraries: false })

    const trigger = screen.getByRole('button', { name: 'Export and import palette' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')
    await user.click(trigger)
    const dialog = getDialog()
    expect(within(dialog).getByRole('tab', { name: 'Export' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(within(dialog).getAllByText('3 colors · Triadic · Vivid').length).toBeGreaterThan(0)
    expect(within(dialog).getByRole('checkbox', { name: 'Palette' })).toBeChecked()
    expect(within(dialog).getByRole('checkbox', { name: 'Favorites' })).toBeDisabled()
    expect(within(dialog).getByRole('checkbox', { name: 'Palette history' })).toBeDisabled()
    const preview = within(dialog).getByLabelText('Export preview')
    expect(preview).toHaveTextContent('"version": 1')
    expect(preview).toHaveTextContent('"anchor": 2')
    expect(preview).toHaveTextContent('"colors"')

    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Export & import' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('copies link, all hex, and JSON/CSS/SVG with inline status feedback', async () => {
    const user = userEvent.setup()
    const writeText = mockClipboard()
    renderApp({ withLibraries: false })
    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    const dialog = getDialog()

    await user.click(within(dialog).getByRole('button', { name: 'Copy link' }))
    await waitFor(() => expect(getStatus()).toHaveTextContent('Palette link copied'))
    const copiedUrl = new URL(writeText.mock.calls[0][0] as string)
    expect(copiedUrl.searchParams.get('palette')).toBe('FF0000-00FF00-0000FF')
    expect(copiedUrl.searchParams.get('harmony')).toBe('triadic')
    expect(copiedUrl.searchParams.get('mood')).toBe('vivid')
    expect(copiedUrl.searchParams.get('anchor')).toBe('2')

    await user.click(within(dialog).getByRole('button', { name: 'Copy all hex' }))
    await waitFor(() => expect(getStatus()).toHaveTextContent('All hex codes copied'))
    expect(writeText.mock.calls[1][0]).toBe('#FF0000\n#00FF00\n#0000FF')

    await user.click(within(dialog).getByRole('button', { name: 'Copy JSON' }))
    await waitFor(() => expect(getStatus()).toHaveTextContent('Palette JSON copied'))
    expect(JSON.parse(writeText.mock.calls[2][0] as string)).toMatchObject({
      version: 1,
      colors: BASE_PALETTE,
      harmony: 'triadic',
      mood: 'vivid',
      anchor: 2,
    })

    await user.click(within(dialog).getByRole('tab', { name: 'CSS' }))
    expect(within(dialog).getByLabelText('Export preview')).toHaveTextContent(
      '--palette-1: #FF0000;',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Copy CSS' }))
    await waitFor(() => expect(getStatus()).toHaveTextContent('CSS copied'))
    expect(writeText.mock.calls[3][0]).toContain('/* Colorslop palette · Triadic · Vivid */')

    await user.click(within(dialog).getByRole('tab', { name: 'Palette card' }))
    expect(within(dialog).getByRole('img', { name: 'Palette card preview' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Download SVG' }))
    expect(getStatus()).toHaveTextContent('Downloaded colorslop-palette.svg')
    expect(downloads.at(-1)).toMatchObject({
      filename: 'colorslop-palette.svg',
      type: 'image/svg+xml',
    })
    expect(await blobText(downloads.at(-1)?.blob ?? null)).toContain('<svg')

    await user.click(within(dialog).getByRole('button', { name: 'Download PNG' }))
    await waitFor(() => expect(getStatus()).toHaveTextContent('Downloaded colorslop-palette.png'))
    expect(downloads.at(-1)).toMatchObject({
      filename: 'colorslop-palette.png',
      type: 'image/png',
    })
  })

  it('reports clipboard failures and still downloads CSS/JSON files', async () => {
    const user = userEvent.setup()
    mockClipboard(false)
    renderApp({ withLibraries: false })
    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    const dialog = getDialog()

    await user.click(within(dialog).getByRole('button', { name: 'Copy all hex' }))
    await waitFor(() => expect(getStatus()).toHaveTextContent(/Couldn't copy to the clipboard/))

    await user.click(within(dialog).getByRole('button', { name: 'Download JSON' }))
    expect(getStatus()).toHaveTextContent('Downloaded colorslop-palette.json')
    expect(downloads.at(-1)).toMatchObject({
      filename: 'colorslop-palette.json',
      type: 'application/json',
    })
    expect(JSON.parse(await blobText(downloads.at(-1)?.blob ?? null)).version).toBe(1)

    await user.click(within(dialog).getByRole('tab', { name: 'CSS' }))
    await user.click(within(dialog).getByRole('button', { name: 'Download CSS' }))
    expect(downloads.at(-1)).toMatchObject({
      filename: 'colorslop-palette.css',
      type: 'text/css',
    })
  })
})

describe('entity selection and JSON exports', () => {
  it('downloads standalone favorites/history JSON and combined backups for selected entities', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    const dialog = getDialog()

    const paletteCheck = within(dialog).getByRole('checkbox', { name: 'Palette' })
    const favoritesCheck = within(dialog).getByRole('checkbox', { name: 'Favorites' })
    const historyCheck = within(dialog).getByRole('checkbox', { name: 'Palette history' })

    // Only Favorites.
    await user.click(paletteCheck)
    await user.click(favoritesCheck)
    expect(within(dialog).getByText('Favorites JSON')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Download favorites' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Download favorites' }))
    const favDownload = downloads.at(-1)
    expect(favDownload).toMatchObject({ filename: 'colorslop-favorites.json', type: 'application/json' })
    expect(JSON.parse(await blobText(favDownload?.blob ?? null))).toEqual({
      version: 1,
      entries: [EXISTING_FAVORITE],
    })

    // Only History.
    await user.click(favoritesCheck)
    await user.click(historyCheck)
    expect(within(dialog).getByText('Palette history JSON')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Download history' }))
    const historyDownload = downloads.at(-1)
    expect(historyDownload).toMatchObject({ filename: 'colorslop-history.json', type: 'application/json' })
    expect(JSON.parse(await blobText(historyDownload?.blob ?? null))).toEqual({
      version: 1,
      entries: [EXISTING_HISTORY],
    })

    // Favorites + History (no palette) -> combined bundle without palette.
    await user.click(favoritesCheck)
    expect(within(dialog).getByText(/Combined backup JSON/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Download backup' }))
    const comboDownload = downloads.at(-1)
    expect(comboDownload?.filename).toBe('colorslop-backup.json')
    const combo = JSON.parse(await blobText(comboDownload?.blob ?? null))
    expect(combo).toMatchObject({ version: 1, kind: 'colorslop-backup' })
    expect(combo).not.toHaveProperty('palette')
    expect(combo.favorites.entries).toHaveLength(1)
    expect(combo.history.entries).toHaveLength(1)

    // Select all and Clear.
    await user.click(within(dialog).getByRole('button', { name: 'Select all' }))
    expect(paletteCheck).toBeChecked()
    expect(favoritesCheck).toBeChecked()
    expect(historyCheck).toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Download backup' }))
    const all = JSON.parse(await blobText(downloads.at(-1)?.blob ?? null))
    expect(all.palette.colors).toEqual(BASE_PALETTE)
    expect(all.favorites.entries).toHaveLength(1)
    expect(all.history.entries).toHaveLength(1)

    await user.click(within(dialog).getByRole('button', { name: 'Clear' }))
    expect(within(dialog).getByText(/Select at least one item above/)).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: /Download/ })).not.toBeInTheDocument()
  })
})

describe('palette JSON import', () => {
  it('previews before applying, resets locks, syncs URL/storage/history, and supports undo', async () => {
    const user = userEvent.setup()
    renderApp()
    const original = getHexes()
    await user.click(screen.getByRole('button', { name: 'Lock color #FF0000' }))

    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    const dialog = getDialog()
    await user.click(within(dialog).getByRole('tab', { name: 'Import' }))
    await uploadImportJson(user, JSON.stringify(IMPORTED_PALETTE))

    await waitFor(() =>
      expect(within(dialog).getByRole('checkbox', { name: 'Import palette' })).toBeChecked(),
    )
    expect(within(dialog).getByText(/3 colors · Analogous · Soft · anchor Color 3/)).toBeInTheDocument()
    // Nothing changes until Import selected.
    expect(getHexes()).toEqual(original)
    expect(window.localStorage.getItem(STORAGE_KEY)).not.toContain('#112233')

    await user.click(within(dialog).getByRole('button', { name: 'Import selected' }))
    expect(screen.queryByRole('dialog', { name: 'Export & import' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export and import palette' })).toHaveFocus()
    expect(getHexes()).toEqual(IMPORTED_PALETTE.colors)
    expect(screen.getByRole('button', { name: 'Harmony: Analogous' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Soft' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Imported palette')
    expect(new URLSearchParams(window.location.search).get('palette')).toBe(
      '112233-445566-778899',
    )
    expect(new URLSearchParams(window.location.search).get('harmony')).toBe('analogous')
    expect(new URLSearchParams(window.location.search).get('mood')).toBe('soft')
    expect(new URLSearchParams(window.location.search).get('anchor')).toBe('3')
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')
    expect(stored).toMatchObject({
      colors: IMPORTED_PALETTE.colors,
      locked: [false, false, false],
      harmony: 'analogous',
      mood: 'soft',
      anchorIndex: 2,
    })
    for (const hex of IMPORTED_PALETTE.colors) {
      expect(screen.getByRole('button', { name: `Lock color ${hex}` })).toBeInTheDocument()
    }

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Vivid' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock color #FF0000' })).toBeInTheDocument()
    expect(new URLSearchParams(window.location.search).get('anchor')).toBe('2')
    const restored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')
    expect(restored.colors).toEqual(original)
    expect(restored.locked).toEqual([true, false, false])
  })

  it('shows validation errors for malformed files and keeps the palette untouched', async () => {
    const user = userEvent.setup()
    renderApp()
    const original = getHexes()
    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    const dialog = getDialog()
    await user.click(within(dialog).getByRole('tab', { name: 'Import' }))

    await uploadImportJson(user, '{broken')
    await waitFor(() => expect(within(dialog).getByText('Invalid JSON file.')).toBeInTheDocument())
    expect(within(dialog).queryByRole('button', { name: 'Import selected' })).not.toBeInTheDocument()

    await uploadImportJson(
      user,
      JSON.stringify({
        version: 1,
        colors: ['#FF0000', 'not-a-color'],
        harmony: 'auto',
        mood: 'auto',
      }),
    )
    await waitFor(() =>
      expect(within(dialog).getByText(/Color 2 \(not-a-color\) is not a valid hex color/)).toBeInTheDocument(),
    )
    expect(within(dialog).getByRole('button', { name: 'Import selected' })).toBeDisabled()
    expect(getHexes()).toEqual(original)
  })
})

describe('combined and library imports', () => {
  it('lets the user import only selected sections from a combined backup and updates libraries without touching the palette', async () => {
    const user = userEvent.setup()
    renderApp()
    const original = getHexes()
    const beforeSearch = window.location.search
    const beforePaletteStorage = window.localStorage.getItem(STORAGE_KEY)

    const backup = {
      version: 1,
      kind: 'colorslop-backup',
      palette: {
        colors: ['#112233', '#445566'],
        harmony: 'complementary',
        mood: 'moody',
      },
      favorites: {
        version: 1,
        entries: [IMPORTED_FAVORITE, DUPLICATE_FAVORITE, { id: 'invalid-favorite' }],
      },
      history: {
        version: 1,
        entries: [EXISTING_HISTORY, IMPORTED_HISTORY, { id: 'bad-history' }],
      },
    }

    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    const dialog = getDialog()
    await user.click(within(dialog).getByRole('tab', { name: 'Import' }))
    await uploadImportJson(user, JSON.stringify(backup))

    await waitFor(() =>
      expect(within(dialog).getByText(/Detected a combined backup/)).toBeInTheDocument(),
    )
    const paletteCheck = within(dialog).getByRole('checkbox', { name: 'Import palette' })
    const favoritesCheck = within(dialog).getByRole('checkbox', { name: 'Import favorites' })
    const historyCheck = within(dialog).getByRole('checkbox', { name: 'Import palette history' })
    expect(paletteCheck).toBeChecked()
    expect(favoritesCheck).toBeChecked()
    expect(historyCheck).toBeChecked()
    expect(within(dialog).getByText(/2 favorites · 1 new · 1 duplicate · 1 skipped/)).toBeInTheDocument()
    expect(within(dialog).getByText(/2 entries · 1 new · 1 duplicate · 1 skipped/)).toBeInTheDocument()
    expect(within(dialog).getByText(/2 colors · Complementary · Moody/)).toBeInTheDocument()

    // Exclude palette, keep both libraries.
    await user.click(paletteCheck)
    await user.click(within(dialog).getByRole('button', { name: 'Import selected' }))

    expect(screen.queryByRole('dialog', { name: 'Export & import' })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Imported favorites and history')
    expect(getHexes()).toEqual(original)
    expect(window.location.search).toBe(beforeSearch)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(beforePaletteStorage)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()

    const storedFavorites = JSON.parse(
      window.localStorage.getItem(FAVORITES_STORAGE_KEY) ?? '{}',
    ).entries as FavoritePalette[]
    expect(storedFavorites.map((entry) => entry.id)).toEqual(['fav-new', 'fav-existing'])
    const storedHistory = JSON.parse(
      window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}',
    ).entries as PaletteHistoryRecord[]
    expect(storedHistory.map((entry) => entry.id)).toEqual(['hist-new', 'hist-existing'])
  })

  it('imports only a palette from a three-section backup when libraries are unchecked', async () => {
    const user = userEvent.setup()
    renderApp()
    const backup = {
      version: 1,
      kind: 'colorslop-backup',
      palette: {
        colors: ['#112233', '#445566'],
        harmony: 'complementary',
        mood: 'moody',
      },
      favorites: { version: 1, entries: [IMPORTED_FAVORITE] },
      history: { version: 1, entries: [IMPORTED_HISTORY] },
    }
    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    const dialog = getDialog()
    await user.click(within(dialog).getByRole('tab', { name: 'Import' }))
    await uploadImportJson(user, JSON.stringify(backup))
    await waitFor(() =>
      expect(within(dialog).getByRole('checkbox', { name: 'Import favorites' })).toBeChecked(),
    )
    await user.click(within(dialog).getByRole('checkbox', { name: 'Import favorites' }))
    await user.click(within(dialog).getByRole('checkbox', { name: 'Import palette history' }))
    await user.click(within(dialog).getByRole('button', { name: 'Import selected' }))

    expect(getHexes()).toEqual(['#112233', '#445566'])
    expect(screen.getByRole('status')).toHaveTextContent('Imported palette')
    expect(
      (JSON.parse(window.localStorage.getItem(FAVORITES_STORAGE_KEY) ?? '{}').entries as FavoritePalette[]).map(
        (entry) => entry.id,
      ),
    ).toEqual(['fav-existing'])
    const storedHistory = JSON.parse(
      window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}',
    ).entries as PaletteHistoryRecord[]
    // Importing the palette records a durable history entry, but the history
    // section from the backup was unchecked and must not be merged.
    expect(storedHistory.map((entry) => entry.id)).not.toContain('hist-new')
    expect(storedHistory.some((entry) => entry.colors.join() === '#112233,#445566')).toBe(true)
  })

  it('imports standalone favorites and history files, including pasted JSON, and reports invalid sections', async () => {
    const user = userEvent.setup()
    renderApp()
    const original = getHexes()
    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    const dialog = getDialog()
    await user.click(within(dialog).getByRole('tab', { name: 'Import' }))

    // Paste a favorites file.
    await user.click(within(dialog).getByText('Paste JSON instead'))
    const paste = within(dialog).getByLabelText('Palette data JSON')
    fireEvent.change(paste, {
      target: {
        value: JSON.stringify({ version: 1, entries: [IMPORTED_FAVORITE] }),
      },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Preview pasted JSON' }))
    expect(within(dialog).getByText(/Detected a favorites file/)).toBeInTheDocument()
    expect(within(dialog).getByRole('checkbox', { name: 'Import favorites' })).toBeChecked()
    expect(within(dialog).queryByRole('checkbox', { name: 'Import palette' })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Import selected' }))
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('status')).toHaveTextContent('Imported favorites')
    expect(
      JSON.parse(window.localStorage.getItem(FAVORITES_STORAGE_KEY) ?? '{}').entries,
    ).toHaveLength(2)

    // Reopen and upload standalone history.
    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    let reopened = getDialog()
    await user.click(within(reopened).getByRole('tab', { name: 'Import' }))
    await uploadImportJson(
      user,
      JSON.stringify({ version: 1, entries: [IMPORTED_HISTORY] }),
      'history.json',
    )
    await waitFor(() =>
      expect(within(reopened).getByText(/Detected a history file/)).toBeInTheDocument(),
    )
    expect(within(reopened).getByRole('checkbox', { name: 'Import palette history' })).toBeChecked()
    await user.click(within(reopened).getByRole('button', { name: 'Import selected' }))
    expect(screen.getByRole('status')).toHaveTextContent('Imported history')
    expect(
      JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}').entries,
    ).toHaveLength(2)

    // Reopen and inspect a backup with valid palette + invalid history section.
    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    reopened = getDialog()
    await user.click(within(reopened).getByRole('tab', { name: 'Import' }))
    await uploadImportJson(
      user,
      JSON.stringify({
        version: 1,
        kind: 'colorslop-backup',
        palette: {
          colors: ['#ABCDEF', '#123456'],
          harmony: 'auto',
          mood: 'auto',
        },
        history: { version: 2, entries: [] },
      }),
    )
    await waitFor(() =>
      expect(within(reopened).getByText(/Unsupported history file\./)).toBeInTheDocument(),
    )
    expect(within(reopened).getByRole('checkbox', { name: 'Import palette' })).toBeChecked()
    expect(within(reopened).queryByRole('checkbox', { name: 'Import palette history' })).not.toBeInTheDocument()
    await user.click(within(reopened).getByRole('button', { name: 'Clear' }))
    expect(within(reopened).queryByRole('checkbox', { name: 'Import palette' })).not.toBeInTheDocument()
  })
})

describe('modal isolation and accessibility', () => {
  it('pauses global shortcuts, closes with Escape, and returns focus with the Space guard', async () => {
    const user = userEvent.setup()
    renderApp({ withLibraries: false })
    const original = getHexes()
    const trigger = screen.getByRole('button', { name: 'Export and import palette' })
    await user.click(trigger)
    const dialog = getDialog()

    await user.keyboard(' ')
    expect(getHexes()).toEqual(original)
    expect(getDialog()).toBeInTheDocument()

    fireEvent(dialog, new Event('cancel', { bubbles: false, cancelable: true }))
    expect(screen.queryByRole('dialog', { name: 'Export & import' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    await user.keyboard(' ')
    expect(screen.queryByRole('dialog', { name: 'Export & import' })).not.toBeInTheDocument()
    expect(getHexes()).not.toEqual(original)
  })

  it('supports keyboard tab switching and closes on backdrop click', async () => {
    const user = userEvent.setup()
    renderApp({ withLibraries: false })
    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    const dialog = getDialog()
    const exportTab = within(dialog).getByRole('tab', { name: 'Export' })
    const importTab = within(dialog).getByRole('tab', { name: 'Import' })
    exportTab.focus()
    await user.keyboard('{ArrowRight}')
    expect(importTab).toHaveFocus()
    expect(importTab).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{Home}')
    expect(exportTab).toHaveFocus()
    await user.keyboard('{End}')
    expect(importTab).toHaveFocus()

    fireEvent.click(dialog)
    expect(screen.queryByRole('dialog', { name: 'Export & import' })).not.toBeInTheDocument()
  })
})
