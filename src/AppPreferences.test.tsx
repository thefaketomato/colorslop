import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import {
  GITHUB_REPO_URL,
  HISTORY_STORAGE_KEY,
  PREFERENCES_STORAGE_KEY,
  STORAGE_KEY,
} from './config'
import type { Preferences } from './lib/preferences'

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF']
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

function renderWithPalette(colors: string[] = BASE_PALETTE, extra = '') {
  setUrlPalette(colors, extra)
  return render(<App />)
}

function getHexes(): string[] {
  return screen
    .getAllByRole('button', { name: HEX_BUTTON })
    .map((button) => button.textContent ?? '')
}

function getUrlParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name)
}

function getPreferencesTrigger(): HTMLElement {
  return screen.getByRole('button', { name: 'Preferences' })
}

function getPreferencesDialog(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Preferences' })
}

function readStoredPreferences(): {
  version: number
  preferences: Preferences
} | null {
  const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY)
  return raw ? (JSON.parse(raw) as { version: number; preferences: Preferences }) : null
}

function getStoredHistoryEntries(): Array<{ colors: string[]; harmony: string; mood: string }> {
  const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY)
  if (!raw) return []
  return (JSON.parse(raw) as { entries: Array<{ colors: string[]; harmony: string; mood: string }> })
    .entries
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

describe('preferences', () => {
  it('opens a draft dialog, edits defaults, resets, and discards on Cancel/Esc/backdrop without changing the palette', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const paletteBefore = window.localStorage.getItem(STORAGE_KEY)
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    const preferencesBefore = window.localStorage.getItem(PREFERENCES_STORAGE_KEY)
    const searchBefore = window.location.search
    const original = getHexes()
    const trigger = getPreferencesTrigger()

    await user.click(trigger)
    let dialog = getPreferencesDialog()
    expect(dialog).toHaveAttribute('open')
    expect(
      within(dialog).getByText(
        'Defaults for new palettes and how swatches are displayed. Your palette colors stay untouched.',
      ),
    ).toBeInTheDocument()

    const slider = within(dialog).getByRole('slider', { name: 'Default color count' })
    const harmony = within(dialog).getByLabelText('Default harmony')
    const mood = within(dialog).getByLabelText('Default mood')
    const showNames = within(dialog).getByRole('switch', { name: 'Show color names' })
    const roundedSwatches = within(dialog).getByRole('switch', {
      name: 'Rounded swatches with spacing',
    })
    const reset = within(dialog).getByRole('button', { name: 'Reset defaults' })
    expect(slider).toHaveValue('5')
    expect(harmony).toHaveValue('auto')
    expect(mood).toHaveValue('auto')
    expect(showNames).toBeChecked()
    expect(roundedSwatches).toBeChecked()
    expect(reset).toBeDisabled()

    // Display settings appear above the generation defaults in DOM/tab order.
    const displayHeading = within(dialog).getByRole('heading', { name: 'Display' })
    const generationHeading = within(dialog).getByRole('heading', {
      name: 'Generation defaults',
    })
    expect(
      displayHeading.compareDocumentPosition(generationHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      showNames.compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(within(dialog).getByText(/New palettes start with/)).toHaveTextContent(
      'New palettes start with 5 colors · Auto · Auto',
    )

    await user.click(within(dialog).getByRole('button', { name: 'Increase default color count' }))
    await user.click(within(dialog).getByRole('button', { name: 'Increase default color count' }))
    expect(slider).toHaveValue('7')
    expect(within(dialog).getByText(/New palettes start with/)).toHaveTextContent(
      'New palettes start with 7 colors · Auto · Auto',
    )
    fireEvent.change(slider, { target: { value: '16' } })
    expect(slider).toHaveValue('16')
    expect(
      within(dialog).getByRole('button', { name: 'Increase default color count' }),
    ).toBeDisabled()
    fireEvent.change(slider, { target: { value: '2' } })
    expect(
      within(dialog).getByRole('button', { name: 'Decrease default color count' }),
    ).toBeDisabled()

    await user.selectOptions(harmony, 'triadic')
    await user.selectOptions(mood, 'vivid')
    expect(harmony).toHaveValue('triadic')
    expect(mood).toHaveValue('vivid')
    expect(within(dialog).getByText('Three evenly spaced hues.')).toBeInTheDocument()
    expect(within(dialog).getByText('Saturated, bright accents.')).toBeInTheDocument()
    expect(within(dialog).getByText(/New palettes start with/)).toHaveTextContent(
      'New palettes start with 2 colors · Triadic · Vivid',
    )
    expect(reset).toBeEnabled()

    await user.click(reset)
    expect(slider).toHaveValue('5')
    expect(harmony).toHaveValue('auto')
    expect(mood).toHaveValue('auto')
    expect(reset).toBeDisabled()

    // Make edits, then verify Cancel discards them and returns focus.
    await user.click(within(dialog).getByRole('button', { name: 'Increase default color count' }))
    await user.selectOptions(harmony, 'tetradic')
    await user.click(showNames)
    await user.click(roundedSwatches)
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBe(preferencesBefore)
    expect(document.querySelectorAll('.swatch__name')).toHaveLength(3)
    expect(document.querySelector('.palette')).not.toHaveClass('palette--bars')
    expect(getHexes()).toEqual(original)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(paletteBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)
    expect(window.location.search).toBe(searchBefore)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    // Escape/cancel and backdrop click also discard drafts.
    await user.click(trigger)
    dialog = getPreferencesDialog()
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Default color count' }), {
      target: { value: '8' },
    })
    fireEvent(
      dialog,
      new Event('cancel', { bubbles: false, cancelable: true }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBe(preferencesBefore)

    await user.click(trigger)
    dialog = getPreferencesDialog()
    await user.selectOptions(within(dialog).getByLabelText('Default mood'), 'soft')
    fireEvent.click(dialog)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBe(preferencesBefore)

    // Palette shortcuts are paused while the modal is open.
    await user.click(trigger)
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' })
    fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true })
    expect(getHexes()).toEqual(original)
    expect(getPreferencesDialog()).toBeInTheDocument()
  })

  it('saves defaults without changing the current palette and uses them for a fresh palette', async () => {
    const user = userEvent.setup()
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(29))
    const initialView = renderWithPalette()
    const original = getHexes()
    const paletteBefore = window.localStorage.getItem(STORAGE_KEY)
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    const searchBefore = window.location.search
    const trigger = getPreferencesTrigger()

    await user.click(trigger)
    let dialog = getPreferencesDialog()
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Default color count' }), {
      target: { value: '8' },
    })
    await user.selectOptions(within(dialog).getByLabelText('Default harmony'), 'triadic')
    await user.selectOptions(within(dialog).getByLabelText('Default mood'), 'vivid')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(readStoredPreferences()).toEqual({
      version: 1,
      preferences: {
        colorCount: 8,
        harmony: 'triadic',
        mood: 'vivid',
        showColorNames: true,
        roundedSwatches: true,
      },
    })
    expect(screen.getByText('Preferences saved')).toBeInTheDocument()

    // Current palette/settings/undo/URL/history are untouched.
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Auto' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(paletteBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)
    expect(window.location.search).toBe(searchBefore)

    // Reopening shows the saved preferences.
    await user.click(trigger)
    dialog = getPreferencesDialog()
    expect(within(dialog).getByRole('slider', { name: 'Default color count' })).toHaveValue('8')
    expect(within(dialog).getByLabelText('Default harmony')).toHaveValue('triadic')
    expect(within(dialog).getByLabelText('Default mood')).toHaveValue('vivid')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    initialView.unmount()

    // A saved palette still wins over preferences on reload.
    window.history.replaceState(null, '', '/')
    const savedView = render(<App />)
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toBeInTheDocument()
    savedView.unmount()

    // With no URL or saved palette, the fresh palette uses the saved defaults.
    window.localStorage.removeItem(STORAGE_KEY)
    window.localStorage.removeItem(HISTORY_STORAGE_KEY)
    window.history.replaceState(null, '', '/')
    render(<App />)
    const generated = getHexes()
    expect(generated).toHaveLength(8)
    expect(new Set(generated).size).toBe(8)
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Vivid' })).toBeInTheDocument()
    expect(getUrlParam('harmony')).toBe('triadic')
    expect(getUrlParam('mood')).toBe('vivid')
  })

  it('toggles display preferences on Save, applies bars and hidden names, and persists them', async () => {
    const user = userEvent.setup()
    const initialView = renderWithPalette()
    const original = getHexes()
    const paletteBefore = window.localStorage.getItem(STORAGE_KEY)
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    const searchBefore = window.location.search
    const trigger = getPreferencesTrigger()

    await user.click(trigger)
    let dialog = getPreferencesDialog()
    const showNames = within(dialog).getByRole('switch', { name: 'Show color names' })
    const roundedSwatches = within(dialog).getByRole('switch', {
      name: 'Rounded swatches with spacing',
    })
    await user.click(showNames)
    await user.click(roundedSwatches)
    expect(showNames).not.toBeChecked()
    expect(roundedSwatches).not.toBeChecked()
    // Draft toggles alone do not change the palette behind the dialog.
    expect(document.querySelectorAll('.swatch__name')).toHaveLength(3)
    expect(document.querySelector('.palette')).not.toHaveClass('palette--bars')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(document.querySelectorAll('.swatch__name')).toHaveLength(3)
    expect(document.querySelector('.palette')).not.toHaveClass('palette--bars')
    expect(readStoredPreferences()).toEqual({
      version: 1,
      preferences: {
        colorCount: 5,
        harmony: 'auto',
        mood: 'auto',
        showColorNames: true,
        roundedSwatches: true,
      },
    })

    await user.click(trigger)
    dialog = getPreferencesDialog()
    await user.click(within(dialog).getByRole('switch', { name: 'Show color names' }))
    await user.click(
      within(dialog).getByRole('switch', { name: 'Rounded swatches with spacing' }),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(screen.getByText('Preferences saved')).toBeInTheDocument()
    expect(document.querySelectorAll('.swatch__name')).toHaveLength(0)
    expect(document.querySelector('.palette')).toHaveClass('palette--bars')
    expect(document.querySelector('.palette')).toHaveClass('palette--columns')
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(paletteBefore)
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)
    expect(window.location.search).toBe(searchBefore)
    expect(readStoredPreferences()).toEqual({
      version: 1,
      preferences: {
        colorCount: 5,
        harmony: 'auto',
        mood: 'auto',
        showColorNames: false,
        roundedSwatches: false,
      },
    })

    // The color editor preview name is hidden too.
    await user.click(screen.getByRole('button', { name: 'Open color editor for #FF0000' }))
    dialog = screen.getByRole('dialog', { name: 'Edit color' })
    expect(dialog.querySelector('.color-editor-preview__name')).toBeNull()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    // Reopening shows the saved state; Reset + Save restores defaults.
    await user.click(trigger)
    dialog = getPreferencesDialog()
    expect(within(dialog).getByRole('switch', { name: 'Show color names' })).not.toBeChecked()
    expect(
      within(dialog).getByRole('switch', { name: 'Rounded swatches with spacing' }),
    ).not.toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Reset defaults' }))
    expect(within(dialog).getByRole('switch', { name: 'Show color names' })).toBeChecked()
    expect(
      within(dialog).getByRole('switch', { name: 'Rounded swatches with spacing' }),
    ).toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(document.querySelectorAll('.swatch__name')).toHaveLength(3)
    expect(document.querySelector('.palette')).not.toHaveClass('palette--bars')

    // Saved display options survive a reload.
    await user.click(trigger)
    dialog = getPreferencesDialog()
    await user.click(within(dialog).getByRole('switch', { name: 'Show color names' }))
    await user.click(
      within(dialog).getByRole('switch', { name: 'Rounded swatches with spacing' }),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    initialView.unmount()
    render(<App />)
    expect(document.querySelectorAll('.swatch__name')).toHaveLength(0)
    expect(document.querySelector('.palette')).toHaveClass('palette--bars')
  })

  it('explains color names in an accessible info bubble with full-list links', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const trigger = getPreferencesTrigger()
    await user.click(trigger)
    const dialog = getPreferencesDialog()
    const infoButton = within(dialog).getByRole('button', { name: 'About color names' })
    expect(infoButton).toHaveAttribute('aria-expanded', 'false')
    expect(within(dialog).queryByRole('note')).toBeNull()

    await user.click(infoButton)
    expect(infoButton).toHaveAttribute('aria-expanded', 'true')
    const bubble = within(dialog).getByRole('note')
    expect(bubble).toHaveAttribute('id', infoButton.getAttribute('aria-controls'))
    expect(bubble).toHaveTextContent(/locally bundled color-name-list/i)
    expect(bubble).toHaveTextContent(/exact hex matches win/i)
    const fullList = within(bubble).getByRole('link', {
      name: 'Browse the full color-name list',
    })
    expect(fullList).toHaveAttribute(
      'href',
      'https://unpkg.com/color-name-list@14.86.0/dist/colornames.json',
    )
    expect(fullList).toHaveAttribute('target', '_blank')
    expect(fullList).toHaveAttribute('rel', 'noopener noreferrer')
    const repo = within(bubble).getByRole('link', { name: 'Source repository' })
    expect(repo).toHaveAttribute('href', 'https://github.com/meodai/color-names')

    // Clicking the info button again closes the bubble.
    await user.click(infoButton)
    expect(within(dialog).queryByRole('note')).toBeNull()

    // Escape closes only the bubble first; a second cancel closes the dialog.
    await user.click(infoButton)
    expect(within(dialog).getByRole('note')).toBeInTheDocument()
    fireEvent(dialog, new Event('cancel', { bubbles: false, cancelable: true }))
    expect(within(dialog).queryByRole('note')).toBeNull()
    expect(getPreferencesDialog()).toBeInTheDocument()
    expect(infoButton).toHaveAttribute('aria-expanded', 'false')
    fireEvent(dialog, new Event('cancel', { bubbles: false, cancelable: true }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    // Clicking outside the bubble also closes it without closing the dialog.
    await user.click(trigger)
    const reopened = getPreferencesDialog()
    await user.click(within(reopened).getByRole('button', { name: 'About color names' }))
    expect(within(reopened).getByRole('note')).toBeInTheDocument()
    await user.click(within(reopened).getByRole('heading', { name: 'Preferences' }))
    expect(within(reopened).queryByRole('note')).toBeNull()
    expect(getPreferencesDialog()).toBeInTheDocument()
  })

  it('ignores corrupt preferences, prefers shared URLs, and includes the trigger in the responsive row', () => {
    const originalWidth = window.innerWidth
    try {
      setViewportWidth(1024)
      window.localStorage.setItem(PREFERENCES_STORAGE_KEY, '{corrupt')
      window.history.replaceState(null, '', '/')
      const initialView = render(<App />)
      expect(getHexes()).toHaveLength(5)
      expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toBeInTheDocument()
      expect(document.querySelector('.topbar__utilities .preferences-trigger')).not.toBeNull()
      expect(document.querySelector('.topbar__utilities .topbar__github')).not.toBeNull()
      expect(document.querySelector('.picker-row .preferences-trigger')).toBeNull()

      setViewportWidth(560)
      expect(document.querySelector('.picker-row .preferences-trigger')).not.toBeNull()
      expect(document.querySelectorAll('.picker-row .style-picker')).toHaveLength(3)
      initialView.unmount()

      window.history.replaceState(null, '', '/?palette=FF0000-00FF00')
      const urlView = render(<App />)
      expect(getHexes()).toEqual(['#FF0000', '#00FF00'])
      expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Mood: Auto' })).toBeInTheDocument()
      urlView.unmount()
    } finally {
      setViewportWidth(originalWidth)
    }
  })

  it('generates instead of reopening preferences when Space is pressed after closing', async () => {
    const user = userEvent.setup()
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(43))
    renderWithPalette()
    const original = getHexes()
    const trigger = getPreferencesTrigger()

    await user.click(trigger)
    await user.click(
      within(getPreferencesDialog()).getByRole('button', { name: 'Cancel' }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    await user.keyboard(' ')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).not.toHaveFocus()
    const afterFirstSpace = getHexes()
    expect(afterFirstSpace).not.toEqual(original)

    // The guard is one-shot; Space still generates on the next press.
    await user.keyboard(' ')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getHexes()).not.toEqual(afterFirstSpace)

    // Normal trigger activation still works when focused later.
    trigger.focus()
    await user.keyboard(' ')
    expect(getPreferencesDialog()).toBeInTheDocument()
    fireEvent(
      getPreferencesDialog(),
      new Event('cancel', { bubbles: false, cancelable: true }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    // Escape close also arms the guard.
    const beforeEscapeSpace = getHexes()
    await user.keyboard(' ')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getHexes()).not.toEqual(beforeEscapeSpace)
    expect(trigger).not.toHaveFocus()
  })

  it('creates a new palette from defaults with fresh locks, one undo step, durable history, and URL/storage sync', async () => {
    const user = userEvent.setup()
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(37))
    renderWithPalette()
    const original = getHexes()
    for (const hex of original) {
      await user.click(screen.getByRole('button', { name: `Lock color ${hex}` }))
    }
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()

    const trigger = getPreferencesTrigger()
    await user.click(trigger)
    const dialog = getPreferencesDialog()
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Default color count' }), {
      target: { value: '6' },
    })
    await user.selectOptions(within(dialog).getByLabelText('Default harmony'), 'triadic')
    await user.selectOptions(within(dialog).getByLabelText('Default mood'), 'vivid')
    await user.click(
      within(dialog).getByRole('button', { name: 'New palette from defaults' }),
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(screen.getByText('New palette created from defaults')).toBeInTheDocument()
    const created = getHexes()
    expect(created).toHaveLength(6)
    expect(new Set(created).size).toBe(6)
    for (const hex of created) {
      expect(screen.getByRole('button', { name: `Lock color ${hex}` })).toBeInTheDocument()
    }
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Vivid' })).toBeInTheDocument()
    expect(getUrlParam('palette')).toBe(created.map((hex) => hex.slice(1)).join('-'))
    expect(getUrlParam('harmony')).toBe('triadic')
    expect(getUrlParam('mood')).toBe('vivid')
    expect(readStoredPreferences()).toEqual({
      version: 1,
      preferences: {
        colorCount: 6,
        harmony: 'triadic',
        mood: 'vivid',
        showColorNames: true,
        roundedSwatches: true,
      },
    })
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')).toMatchObject({
      colors: created,
      locked: [false, false, false, false, false, false],
      harmony: 'triadic',
      mood: 'vivid',
    })
    const historyAfterCreate = getStoredHistoryEntries()
    expect(historyAfterCreate).toHaveLength(1)
    expect(historyAfterCreate[0]).toMatchObject({
      colors: created,
      harmony: 'triadic',
      mood: 'vivid',
    })

    // One Undo restores the previous palette, settings, and all locks.
    const undo = screen.getByRole('button', { name: 'Undo last change' })
    expect(undo).toBeEnabled()
    await user.click(undo)
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Auto' })).toBeInTheDocument()
    for (const hex of original) {
      expect(screen.getByRole('button', { name: `Unlock color ${hex}` })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    }
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(getStoredHistoryEntries()).toHaveLength(1)
  })

  it('links to the source repository from the desktop topbar and the Preferences dialog on compact layouts', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const originalWidth = window.innerWidth
    try {
      const topbarLink = screen.getByRole('link', {
        name: 'View Colorslop source on GitHub',
      })
      expect(topbarLink).toHaveAttribute('href', GITHUB_REPO_URL)
      expect(topbarLink).toHaveAttribute('target', '_blank')
      expect(topbarLink).toHaveAttribute('rel', 'noopener noreferrer')
      expect(topbarLink.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')

      const trigger = getPreferencesTrigger()
      await user.click(trigger)
      let dialog = getPreferencesDialog()
      const dialogLink = within(dialog).getByRole('link', {
        name: 'Source code on GitHub',
      })
      expect(dialogLink).toHaveAttribute('href', GITHUB_REPO_URL)
      expect(dialogLink).toHaveAttribute('target', '_blank')
      expect(dialogLink).toHaveAttribute('rel', 'noopener noreferrer')
      expect(dialog).toHaveAttribute('open')
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

      // Compact picker layouts keep four chips; the dialog still carries the link.
      setViewportWidth(400)
      expect(
        screen.queryByRole('link', { name: 'View Colorslop source on GitHub' }),
      ).not.toBeInTheDocument()
      await user.click(getPreferencesTrigger())
      dialog = getPreferencesDialog()
      expect(
        within(dialog).getByRole('link', { name: 'Source code on GitHub' }),
      ).toHaveAttribute('href', GITHUB_REPO_URL)
    } finally {
      setViewportWidth(originalWidth)
    }
  })
})
