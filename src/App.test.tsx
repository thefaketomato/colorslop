import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { HISTORY_STORAGE_KEY, STORAGE_KEY } from './config'
import { COLOR_NAME_LIST_VARIANT } from './lib/colorNames'

const BASE_PALETTE = [
  '#FF0000',
  '#00FF00',
  '#0000FF',
  '#FFFF00',
  '#FF00FF',
  '#00FFFF',
  '#FF8800',
  '#8800FF',
  '#00FF88',
  '#FF0088',
  '#88FF00',
  '#0088FF',
  '#884400',
  '#448800',
  '#004488',
  '#884488',
]

const HEX_BUTTON = /^Edit color #[0-9A-F]{6}$/
const SWATCH_GROUP = /^Color \d+ of \d+:/

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function paletteOf(count: number): string[] {
  return BASE_PALETTE.slice(0, count)
}

function setUrlPalette(colors: string[]): void {
  const token = colors.map((hex) => hex.slice(1)).join('-')
  window.history.replaceState(null, '', `/?palette=${token}`)
}

function setUrlPaletteCount(count: number): string[] {
  const colors = paletteOf(count)
  setUrlPalette(colors)
  return colors
}

function renderWithPalette(count: number): string[] {
  const colors = setUrlPaletteCount(count)
  render(<App />)
  return colors
}

function getSwatches(): HTMLElement[] {
  return screen.getAllByRole('group', { name: SWATCH_GROUP })
}

function getHexes(): string[] {
  return screen.getAllByRole('button', { name: HEX_BUTTON }).map((button) => button.textContent ?? '')
}

function getUrlPalette(): string | null {
  return new URLSearchParams(window.location.search).get('palette')
}

function getUrlParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name)
}

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('loading and sharing', () => {
  it('loads a palette from the URL and keeps URL and storage in sync', () => {
    renderWithPalette(3)

    expect(getSwatches()).toHaveLength(3)
    expect(getHexes()).toEqual(['#FF0000', '#00FF00', '#0000FF'])
    expect(getUrlPalette()).toBe('FF0000-00FF00-0000FF')

    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')
    expect(stored).toEqual({
      version: 1,
      colors: ['#FF0000', '#00FF00', '#0000FF'],
      locked: [false, false, false],
      harmony: 'auto',
      mood: 'auto',
      anchorIndex: null,
    })
  })

  it('generates a default palette when no URL or saved palette exists', () => {
    render(<App />)
    expect(getSwatches()).toHaveLength(5)
    expect(getHexes()).toHaveLength(5)
    for (const hex of getHexes()) {
      expect(hex).toMatch(/^#[0-9A-F]{6}$/)
    }
    expect(getUrlPalette()).toMatch(/^[0-9A-F]{6}(-[0-9A-F]{6}){4}$/)
  })

  it('ignores a malformed URL palette and falls back to local storage', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        colors: ['#111111', '#222222', '#333333'],
        locked: [false, true, false],
      }),
    )
    window.history.replaceState(null, '', '/?palette=not-a-palette')
    render(<App />)

    expect(getHexes()).toEqual(['#111111', '#222222', '#333333'])
    expect(screen.getByRole('button', { name: 'Unlock color #222222' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(getUrlPalette()).toBe('111111-222222-333333')
  })

  it('keeps saved locks across a reload when the URL palette is unchanged', async () => {
    const user = userEvent.setup()
    setUrlPalette(paletteOf(3))
    const { unmount } = render(<App />)
    await user.click(screen.getByRole('button', { name: 'Lock color #FF0000' }))
    expect(screen.getByRole('button', { name: 'Unlock color #FF0000' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(getUrlPalette()).toBe('FF0000-00FF00-0000FF')
    unmount()

    render(<App />)
    expect(screen.getByRole('button', { name: 'Unlock color #FF0000' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(getUrlPalette()).toBe('FF0000-00FF00-0000FF')
  })

  it('opens a different shared URL palette unlocked even if another palette is saved', async () => {
    const user = userEvent.setup()
    setUrlPaletteCount(5)
    const { unmount } = render(<App />)
    await user.click(screen.getByRole('button', { name: 'Lock color #FF0000' }))
    unmount()

    setUrlPalette(['#123456', '#ABCDEF'])
    render(<App />)
    expect(getHexes()).toEqual(['#123456', '#ABCDEF'])
    expect(screen.getByRole('button', { name: 'Lock color #123456' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })
})

describe('generation, locks and undo', () => {
  it('generates unlocked colors only and restores the previous palette with undo', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(5)

    await user.click(screen.getByRole('button', { name: 'Lock color #FF0000' }))
    await user.keyboard(' ')

    const generated = getHexes()
    expect(generated).toHaveLength(5)
    expect(generated[0]).toBe('#FF0000')
    for (const hex of generated) expect(hex).toMatch(/^#[0-9A-F]{6}$/)
    expect(generated.slice(1)).not.toEqual(original.slice(1))
    expect(new Set(generated).size).toBe(5)
    expect(getUrlPalette()).toBe(generated.map((hex) => hex.slice(1)).join('-'))

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('keeps a lock toggled after generation when undoing', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(5)

    await user.click(screen.getByRole('button', { name: 'Lock color #FF0000' }))
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const generated = getHexes()
    expect(generated[0]).toBe('#FF0000')
    expect(generated).not.toEqual(original)

    await user.click(screen.getByRole('button', { name: `Lock color ${generated[1]}` }))
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))

    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Unlock color #FF0000' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock color #00FF00' })).toBeInTheDocument()
  })

  it('explains why nothing happens when every color is locked', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)

    for (const hex of original) {
      await user.click(screen.getByRole('button', { name: `Lock color ${hex}` }))
    }
    await user.click(screen.getByRole('button', { name: 'Generate' }))

    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('status')).toHaveTextContent(
      'All colors are locked. Unlock a color to generate.',
    )
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('supports keyboard undo outside of text fields', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(5)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(getHexes()).not.toEqual(original)

    await user.keyboard('{Control>}z{/Control}')
    expect(getHexes()).toEqual(original)
  })

  it('redoes palette and settings changes with the toolbar and keyboard, syncing URL/storage without recording history', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    const getRedo = () => screen.getByRole('button', { name: 'Redo last change' })
    expect(getRedo()).toBeDisabled()
    expect(getRedo()).toHaveAttribute('title', 'Nothing to redo')
    expect(getRedo()).toHaveAttribute('aria-keyshortcuts', 'Control+Shift+Z Meta+Shift+Z')

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    await user.click(
      within(screen.getByRole('dialog', { name: 'Color harmony' })).getByRole('radio', {
        name: /^Triadic/,
      }),
    )
    const afterHarmony = getHexes()
    expect(afterHarmony).not.toEqual(original)

    await user.click(screen.getAllByRole('button', { name: /^Edit color #/ })[0])
    const input = screen.getByRole('textbox', { name: 'Hex code for color 1' })
    await user.clear(input)
    await user.type(input, '123456{Enter}')
    const afterEdit = getHexes()
    expect(afterEdit).toEqual(['#123456', ...afterHarmony.slice(1)])
    expect(JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}').entries).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(afterHarmony)
    expect(getRedo()).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toBeInTheDocument()
    expect(getUrlParam('harmony')).toBeNull()

    await user.click(getRedo())
    expect(getHexes()).toEqual(afterHarmony)
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
    expect(getUrlParam('harmony')).toBe('triadic')
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')).toMatchObject({
      colors: afterHarmony,
      harmony: 'triadic',
      mood: 'auto',
    })
    expect(JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}').entries).toHaveLength(2)

    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
    expect(getHexes()).toEqual(afterEdit)
    expect(getUrlPalette()).toBe(afterEdit.map((hex) => hex.slice(1)).join('-'))
    expect(getRedo()).toBeDisabled()
    expect(JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}').entries).toHaveLength(2)

    await user.keyboard('{Control>}z{/Control}')
    expect(getHexes()).toEqual(afterHarmony)
    await user.keyboard('{Meta>}{Shift>}z{/Shift}{/Meta}')
    expect(getHexes()).toEqual(afterEdit)
  })

  it('keeps redo across lock toggles, preserves current locks on redo, and clears redo after a new action', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const generated = getHexes()
    expect(generated).not.toEqual(original)

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    const redo = screen.getByRole('button', { name: 'Redo last change' })
    expect(redo).toBeEnabled()

    await user.click(screen.getAllByRole('button', { name: /^Lock color / })[0])
    expect(redo).toBeEnabled()
    await user.click(redo)
    expect(getHexes()).toEqual(generated)
    expect(screen.getAllByRole('button', { name: /^Unlock color / })).toHaveLength(1)
    expect(redo).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    expect(redo).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Add a color' }))
    expect(getHexes()).toHaveLength(4)
    expect(redo).toBeDisabled()
    expect(redo).toHaveAttribute('title', 'Nothing to redo')
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
    expect(getHexes()).toHaveLength(4)
  })

  it('lets a focused lock button handle Space natively instead of generating', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    const lockButton = screen.getByRole('button', { name: 'Lock color #FF0000' })
    lockButton.focus()
    await user.keyboard(' ')

    expect(lockButton).toHaveAttribute('aria-pressed', 'true')
    expect(getHexes()).toEqual(original)
  })
})

describe('adding and removing colors', () => {
  it('adds random colors until the maximum of 16 is reached', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(14)
    const addButton = screen.getByRole('button', { name: 'Add a color' })

    await user.click(addButton)
    await user.click(addButton)
    expect(getSwatches()).toHaveLength(16)
    expect(addButton).toBeDisabled()
    expect(addButton).toHaveAttribute('title', 'Maximum of 16 colors reached')

    const all = getHexes()
    expect(all.slice(0, 14)).toEqual(original)
    expect(new Set(all).size).toBe(16)
    expect(getUrlPalette()).toBe(all.map((hex) => hex.slice(1)).join('-'))
  })

  it('moves keyboard focus to the next/previous remove button, then to Add at the minimum', async () => {
    const user = userEvent.setup()
    renderWithPalette(5)

    const removeSecond = screen.getByRole('button', { name: 'Remove color #00FF00' })
    removeSecond.focus()
    await user.keyboard('{Enter}')
    expect(getHexes()).toEqual(['#FF0000', '#0000FF', '#FFFF00', '#FF00FF'])
    expect(screen.getByRole('button', { name: 'Remove color #0000FF' })).toHaveFocus()

    const removeLast = screen.getByRole('button', { name: 'Remove color #FF00FF' })
    removeLast.focus()
    await user.keyboard('{Enter}')
    expect(getHexes()).toEqual(['#FF0000', '#0000FF', '#FFFF00'])
    expect(screen.getByRole('button', { name: 'Remove color #FFFF00' })).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(getHexes()).toEqual(['#FF0000', '#0000FF'])
    expect(screen.getByRole('button', { name: 'Remove color #FF0000' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Add a color' })).toHaveFocus()
  })

  it('does not steal focus after pointer removal', async () => {
    const user = userEvent.setup()
    renderWithPalette(4)
    await user.click(screen.getByRole('button', { name: 'Remove color #00FF00' }))
    expect(getHexes()).toEqual(['#FF0000', '#0000FF', '#FFFF00'])
    expect(screen.getByRole('button', { name: 'Remove color #0000FF' })).not.toHaveFocus()
    expect(screen.getByRole('button', { name: 'Add a color' })).not.toHaveFocus()
  })

  it('disables removal at two colors and re-enables adding after removing from a full palette', async () => {
    const user = userEvent.setup()
    setUrlPaletteCount(2)
    const { unmount } = render(<App />)
    expect(screen.getByRole('button', { name: 'Remove color #FF0000' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove color #00FF00' })).toBeDisabled()
    unmount()

    window.localStorage.clear()
    setUrlPaletteCount(16)
    render(<App />)
    expect(screen.getByRole('button', { name: 'Add a color' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Remove color #FF0000' }))
    expect(getSwatches()).toHaveLength(15)
    expect(screen.getByRole('button', { name: 'Add a color' })).toBeEnabled()
    expect(getUrlPalette()).not.toContain('FF0000')
  })
})

describe('hex editing', () => {
  it('edits a hex value, normalizes shorthand, and can undo it', async () => {
    const user = userEvent.setup()
    renderWithPalette(3)

    await user.click(screen.getByRole('button', { name: 'Edit color #FF0000' }))
    const input = screen.getByRole('textbox', { name: 'Hex code for color 1' })
    expect(input).toHaveValue('#FF0000')
    expect(input).toHaveFocus()

    await user.clear(input)
    await user.type(input, '0f8{Enter}')

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(getHexes()[0]).toBe('#00FF88')
    expect(screen.getByRole('group', { name: 'Color 1 of 3: #00FF88' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit color #00FF88' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()[0]).toBe('#FF0000')
  })

  it('shows an inline error for invalid hex and keeps the editor open until fixed or escaped', async () => {
    const user = userEvent.setup()
    renderWithPalette(3)

    await user.click(screen.getByRole('button', { name: 'Edit color #FF0000' }))
    const input = screen.getByRole('textbox', { name: 'Hex code for color 1' })
    await user.clear(input)
    await user.type(input, 'zzz{Enter}')

    expect(screen.getByRole('alert')).toHaveTextContent('Invalid hex')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveFocus()
    expect(getHexes()).toEqual(['#00FF00', '#0000FF'])

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit color #FF0000' })).toHaveFocus()
    expect(getUrlPalette()).toBe('FF0000-00FF00-0000FF')
  })

  it('commits valid drafts on blur and discards invalid drafts on blur', async () => {
    const user = userEvent.setup()
    renderWithPalette(3)
    const main = screen.getByRole('main')

    await user.click(screen.getByRole('button', { name: 'Edit color #FF0000' }))
    let input = screen.getByRole('textbox', { name: 'Hex code for color 1' })
    await user.clear(input)
    await user.type(input, '#abc')
    await user.click(main)
    expect(getHexes()[0]).toBe('#AABBCC')

    await user.click(screen.getByRole('button', { name: 'Edit color #AABBCC' }))
    input = screen.getByRole('textbox', { name: 'Hex code for color 1' })
    await user.clear(input)
    await user.type(input, 'nope')
    await user.click(main)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(getHexes()[0]).toBe('#AABBCC')
  })

  it('does not trigger generation when typing a space in the hex editor', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)

    await user.click(screen.getByRole('button', { name: 'Edit color #FF0000' }))
    const input = screen.getByRole('textbox', { name: 'Hex code for color 1' })
    await user.type(input, ' ')
    expect(input).toHaveFocus()
    expect(getHexes()).toEqual(original.slice(1))

    await user.keyboard('{Escape}')
    expect(getHexes()).toEqual(original)
  })

  it('generates on Space after finishing inline hex editing with Escape or Enter', async () => {
    const user = userEvent.setup()
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(31))
    renderWithPalette(3)

    // Cancel with Escape: focus returns to the hex button, but the next Space
    // generates instead of natively reopening the editor.
    await user.click(screen.getByRole('button', { name: 'Edit color #FF0000' }))
    expect(screen.getByRole('textbox', { name: 'Hex code for color 1' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    const firstTrigger = screen.getByRole('button', { name: 'Edit color #FF0000' })
    expect(firstTrigger).toHaveFocus()

    await user.keyboard(' ')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(firstTrigger).not.toHaveFocus()
    const afterFirstSpace = getHexes()
    expect(afterFirstSpace).not.toEqual(['#FF0000', '#00FF00', '#0000FF'])

    // Normal keyboard activation still opens the editor when the trigger is
    // focused later.
    const generatedTrigger = screen.getByRole('button', {
      name: `Edit color ${afterFirstSpace[0]}`,
    })
    generatedTrigger.focus()
    await user.keyboard(' ')
    const input = screen.getByRole('textbox', { name: 'Hex code for color 1' })
    expect(input).toHaveFocus()

    // Commit with Enter: the next Space also generates rather than reopening.
    await user.clear(input)
    await user.type(input, '#123456{Enter}')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    const editedTrigger = screen.getByRole('button', { name: 'Edit color #123456' })
    expect(editedTrigger).toHaveFocus()
    const afterEdit = getHexes()
    expect(afterEdit[0]).toBe('#123456')

    await user.keyboard(' ')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(editedTrigger).not.toHaveFocus()
    expect(getHexes()).not.toEqual(afterEdit)
  })
})

describe('color names', () => {
  it('shows names on swatches, updates live while editing, and keeps names derived from hex', async () => {
    const user = userEvent.setup()
    renderWithPalette(3)
    expect(document.querySelector('.app')).toHaveAttribute(
      'data-color-name-list',
      COLOR_NAME_LIST_VARIANT,
    )
    expect(within(getSwatches()[0]).getByText('Red')).toBeInTheDocument()
    expect(within(getSwatches()[1]).getByText('Green')).toBeInTheDocument()
    expect(within(getSwatches()[2]).getByText('Blue')).toBeInTheDocument()

    // Inline hex drafts update the visible name live; Escape restores it.
    await user.click(screen.getByRole('button', { name: 'Edit color #FF0000' }))
    const input = screen.getByRole('textbox', { name: 'Hex code for color 1' })
    await user.clear(input)
    await user.type(input, '000000')
    expect(within(getSwatches()[0]).getByText('Black')).toBeInTheDocument()
    expect(within(getSwatches()[0]).queryByText('Red')).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(within(getSwatches()[0]).getByText('Red')).toBeInTheDocument()

    // Committing the hex updates the name, and undo recalculates it.
    await user.click(screen.getByRole('button', { name: 'Edit color #FF0000' }))
    const commitInput = screen.getByRole('textbox', { name: 'Hex code for color 1' })
    await user.clear(commitInput)
    await user.type(commitInput, 'ffffff{Enter}')
    expect(within(getSwatches()[0]).getByText('White')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(within(getSwatches()[0]).getByText('Red')).toBeInTheDocument()

    // The color editor previews the draft name and Apply updates the swatch.
    await user.click(screen.getByRole('button', { name: 'Open color editor for #FF0000' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit color' })
    const previewName = dialog.querySelector('.color-editor-preview__name')
    expect(previewName).toHaveTextContent('Red')
    const hexField = within(dialog).getByRole('textbox', { name: 'Hex' })
    await user.clear(hexField)
    await user.type(hexField, '#0000ff{Enter}')
    expect(previewName).toHaveTextContent('Blue')
    await user.click(within(dialog).getByRole('button', { name: 'Reset' }))
    expect(previewName).toHaveTextContent('Red')
    await user.clear(hexField)
    await user.type(hexField, '#0000ff{Enter}')
    await user.click(within(dialog).getByRole('button', { name: 'Apply color' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(within(getSwatches()[0]).getByText('Blue')).toBeInTheDocument()
  })

  it('keeps original color names during color vision simulation', async () => {
    const user = userEvent.setup()
    renderWithPalette(3)
    await user.click(screen.getByRole('button', { name: /^Color vision: / }))
    const visionPanel = screen.getByRole('complementary', {
      name: 'Color vision simulation',
    })
    await user.click(within(visionPanel).getByRole('radio', { name: /^Deuteranopia/ }))

    expect(
      Array.from(document.querySelectorAll('.swatch__name')).map(
        (element) => element.textContent,
      ),
    ).toEqual(['Red', 'Green', 'Blue'])
  })
})

describe('clipboard actions', () => {
  function mockClipboard() {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    return writeText
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
    Reflect.deleteProperty(document, 'execCommand')
  })

  it('copies a swatch hex with confirmation feedback', async () => {
    const user = userEvent.setup()
    const writeText = mockClipboard()
    renderWithPalette(3)

    const firstSwatch = getSwatches()[0]
    const copyButton = within(firstSwatch).getByRole('button', { name: 'Copy #FF0000' })
    await user.click(copyButton)

    expect(writeText).toHaveBeenCalledWith('#FF0000')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Copied #FF0000'))
    expect(copyButton).toHaveClass('is-active')
    expect(copyButton).toHaveAttribute('title', 'Copied!')
  })

  it('copies a shareable link from the export dialog for the current palette', async () => {
    const user = userEvent.setup()
    const writeText = mockClipboard()
    renderWithPalette(3)

    await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
    const dialog = screen.getByRole('dialog', { name: 'Export & import' })
    await user.click(within(dialog).getByRole('button', { name: 'Copy link' }))

    await waitFor(() =>
      expect(within(dialog).getByRole('status')).toHaveTextContent('Palette link copied'),
    )
    expect(writeText).toHaveBeenCalledTimes(1)
    const copiedUrl = writeText.mock.calls[0][0] as string
    expect(new URL(copiedUrl).searchParams.get('palette')).toBe('FF0000-00FF00-0000FF')
  })

  it('reports when copying is blocked', async () => {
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

    await user.click(screen.getByRole('button', { name: 'Copy #FF0000' }))
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent("Couldn't copy to clipboard"),
    )
    expect(within(getSwatches()[0]).getByRole('button', { name: 'Copy #FF0000' })).not.toHaveClass(
      'is-active',
    )
  })
})

describe('harmony and mood pickers', () => {
  it('shows Auto defaults and opens accessible radio-group dialogs', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)

    const harmonyTrigger = screen.getByRole('button', { name: 'Harmony: Auto' })
    const moodTrigger = screen.getByRole('button', { name: 'Mood: Auto' })
    expect(harmonyTrigger).toHaveAttribute('aria-haspopup', 'dialog')
    expect(harmonyTrigger).toHaveAttribute('aria-expanded', 'false')
    expect(moodTrigger).toHaveAttribute('aria-expanded', 'false')

    await user.click(harmonyTrigger)
    expect(harmonyTrigger).toHaveAttribute('aria-expanded', 'true')

    const dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    const group = within(dialog).getByRole('radiogroup', { name: 'Color harmony' })
    const radios = within(group).getAllByRole('radio')
    expect(radios).toHaveLength(8)
    expect(radios.map((radio) => radio.textContent)).toEqual([
      expect.stringMatching(/^Auto/),
      expect.stringMatching(/^Analogous/),
      expect.stringMatching(/^Complementary/),
      expect.stringMatching(/^Split complementary/),
      expect.stringMatching(/^Triadic/),
      expect.stringMatching(/^Tetradic/),
      expect.stringMatching(/^Monochromatic/),
      expect.stringMatching(/^Spectrum/),
    ])
    expect(within(group).getByRole('radio', { name: /^Auto/ })).toHaveAttribute('aria-checked', 'true')
    expect(within(group).getByRole('radio', { name: /^Auto/ })).toHaveFocus()
    expect(within(group).getByRole('radio', { name: /^Triadic/ })).toHaveAttribute('tabindex', '-1')

    // Opening the other picker closes the first one.
    await user.click(moodTrigger)
    expect(screen.queryByRole('dialog', { name: 'Color harmony' })).not.toBeInTheDocument()
    const moodDialog = screen.getByRole('dialog', { name: 'Tone mood' })
    expect(within(moodDialog).getAllByRole('radio')).toHaveLength(5)
    expect(within(moodDialog).getByRole('radio', { name: /^Auto/ })).toHaveFocus()
    expect(getHexes()).toEqual(original)
  })

  it('regenerates immediately on harmony selection, respects locks, and undo restores mode and colors', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    await user.click(screen.getByRole('button', { name: 'Lock color #FF0000' }))

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    const dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    await user.click(within(dialog).getByRole('radio', { name: /^Triadic/ }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: 'Harmony: Triadic' })
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    const generated = getHexes()
    expect(generated).toHaveLength(3)
    expect(generated[0]).toBe('#FF0000')
    expect(generated.slice(1)).not.toEqual(original.slice(1))
    expect(new Set(generated).size).toBe(3)
    expect(getUrlParam('harmony')).toBe('triadic')
    expect(getUrlParam('mood')).toBeNull()

    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')
    expect(stored.harmony).toBe('triadic')
    expect(stored.mood).toBe('auto')
    expect(stored.colors).toEqual(generated)

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toBeInTheDocument()
    expect(getUrlParam('harmony')).toBeNull()
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('regenerates on mood selection, shares both modes, and undo steps back one change at a time', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    try {
      const original = renderWithPalette(3)

      await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
      await user.click(
        within(screen.getByRole('dialog', { name: 'Color harmony' })).getByRole('radio', {
          name: /^Triadic/,
        }),
      )
      const afterHarmony = getHexes()
      expect(afterHarmony).not.toEqual(original)

      await user.click(screen.getByRole('button', { name: 'Mood: Auto' }))
      const moodDialog = screen.getByRole('dialog', { name: 'Tone mood' })
      await user.click(within(moodDialog).getByRole('radio', { name: /^Vivid/ }))

      const afterMood = getHexes()
      expect(afterMood).not.toEqual(afterHarmony)
      expect(screen.getByRole('button', { name: 'Mood: Vivid' })).toHaveFocus()
      expect(getUrlParam('harmony')).toBe('triadic')
      expect(getUrlParam('mood')).toBe('vivid')

      await user.click(screen.getByRole('button', { name: 'Export and import palette' }))
      const exportDialog = screen.getByRole('dialog', { name: 'Export & import' })
      await user.click(within(exportDialog).getByRole('button', { name: 'Copy link' }))
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
      const copied = new URL(writeText.mock.calls[0][0] as string)
      expect(copied.searchParams.get('harmony')).toBe('triadic')
      expect(copied.searchParams.get('mood')).toBe('vivid')
      expect(copied.searchParams.get('palette')).toBe(
        afterMood.map((hex) => hex.slice(1)).join('-'),
      )
      await user.click(within(exportDialog).getByRole('button', { name: 'Close' }))

      await user.click(screen.getByRole('button', { name: 'Undo last change' }))
      expect(getHexes()).toEqual(afterHarmony)
      expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Mood: Auto' })).toBeInTheDocument()
      expect(getUrlParam('harmony')).toBe('triadic')
      expect(getUrlParam('mood')).toBeNull()

      await user.click(screen.getByRole('button', { name: 'Undo last change' }))
      expect(getHexes()).toEqual(original)
      expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toBeInTheDocument()
      expect(getUrlParam('harmony')).toBeNull()
      expect(getUrlParam('mood')).toBeNull()
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('treats selecting the active mode as a no-op', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    const dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    await user.click(
      within(within(dialog).getByRole('radiogroup', { name: 'Color harmony' })).getByRole(
        'radio',
        { name: /^Auto/ },
      ),
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toHaveFocus()
    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(getUrlParam('harmony')).toBeNull()
  })

  it('updates the setting without regenerating or creating history when every color is locked', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    for (const hex of original) {
      await user.click(screen.getByRole('button', { name: `Lock color ${hex}` }))
    }

    await user.click(screen.getByRole('button', { name: 'Mood: Auto' }))
    const dialog = screen.getByRole('dialog', { name: 'Tone mood' })
    await user.click(within(dialog).getByRole('radio', { name: /^Moody/ }))

    expect(getHexes()).toEqual(original)
    expect(screen.getByRole('button', { name: 'Mood: Moody' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'All colors are locked. Unlock a color to regenerate.',
    )
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(getUrlParam('mood')).toBe('moody')
  })

  it('generates on Space after selecting a harmony or mood instead of reopening the picker', async () => {
    const user = userEvent.setup()
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(17))
    const original = renderWithPalette(3)

    // Pointer selection returns focus to the trigger, but Space still generates.
    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    await user.click(
      within(screen.getByRole('dialog', { name: 'Color harmony' })).getByRole('radio', {
        name: /^Triadic/,
      }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const harmonyTrigger = screen.getByRole('button', { name: 'Harmony: Triadic' })
    expect(harmonyTrigger).toHaveFocus()
    const afterHarmony = getHexes()
    expect(afterHarmony).not.toEqual(original)

    await user.keyboard(' ')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const afterSpace = getHexes()
    expect(afterSpace).not.toEqual(afterHarmony)
    expect(harmonyTrigger).not.toHaveFocus()
    expect(getUrlParam('harmony')).toBe('triadic')

    // Keyboard selection works the same for the mood selector.
    const moodTrigger = screen.getByRole('button', { name: 'Mood: Auto' })
    moodTrigger.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('dialog', { name: 'Tone mood' })).toBeInTheDocument()
    await user.keyboard('{ArrowDown}')
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const balancedTrigger = screen.getByRole('button', { name: 'Mood: Balanced' })
    expect(balancedTrigger).toHaveFocus()
    const afterMood = getHexes()
    expect(afterMood).not.toEqual(afterSpace)

    await user.keyboard(' ')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getHexes()).not.toEqual(afterMood)
    expect(getUrlParam('mood')).toBe('balanced')

    // Space still opens a picker normally when its trigger is focused later.
    harmonyTrigger.focus()
    await user.keyboard(' ')
    expect(screen.getByRole('dialog', { name: 'Color harmony' })).toBeInTheDocument()
  })

  it('supports roving arrow-key navigation, Enter to apply, and Escape to cancel', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)
    const trigger = screen.getByRole('button', { name: 'Harmony: Auto' })
    trigger.focus()

    await user.keyboard('{Enter}')
    let dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    expect(
      within(within(dialog).getByRole('radiogroup', { name: 'Color harmony' })).getByRole(
        'radio',
        { name: /^Auto/ },
      ),
    ).toHaveFocus()

    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}')
    const triadicOption = within(dialog).getByRole('radio', { name: /^Triadic/ })
    expect(triadicOption).toHaveFocus()
    expect(triadicOption).toHaveAttribute('aria-checked', 'false')

    await user.keyboard('{Enter}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toHaveFocus()
    const triadicPalette = getHexes()
    expect(triadicPalette).not.toEqual(original)
    expect(getUrlParam('harmony')).toBe('triadic')

    await user.keyboard('{Enter}')
    dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    expect(within(dialog).getByRole('radio', { name: /^Triadic/ })).toHaveFocus()

    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(within(dialog).getByRole('radio', { name: /^Complementary/ })).toHaveFocus()
    expect(getHexes()).toEqual(triadicPalette)

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toHaveFocus()
    expect(getHexes()).toEqual(triadicPalette)
    expect(getUrlParam('harmony')).toBe('triadic')
  })

  it('closes on outside pointer interaction or keyboard focus leaving the picker', async () => {
    const user = userEvent.setup()
    const original = renderWithPalette(3)

    await user.click(screen.getByRole('button', { name: 'Mood: Auto' }))
    expect(screen.getByRole('dialog', { name: 'Tone mood' })).toBeInTheDocument()
    await user.click(screen.getByRole('main'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getHexes()).toEqual(original)

    const trigger = screen.getByRole('button', { name: 'Mood: Auto' })
    trigger.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('dialog', { name: 'Tone mood' })).toBeInTheDocument()
    await user.tab()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getHexes()).toEqual(original)
  })

  it('loads modes from the URL, persists them with locks across reloads, and ignores invalid values', async () => {
    const user = userEvent.setup()
    const invalidUrl = '/?palette=FF0000-00FF00-0000FF&harmony=triad&mood=pastel'
    window.history.replaceState(null, '', invalidUrl)
    const invalidRender = render(<App />)
    expect(screen.getByRole('button', { name: 'Harmony: Auto' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Auto' })).toBeInTheDocument()
    expect(getUrlParam('harmony')).toBeNull()
    expect(getUrlParam('mood')).toBeNull()
    invalidRender.unmount()

    window.localStorage.clear()
    window.history.replaceState(
      null,
      '',
      '/?palette=FF0000-00FF00-0000FF&harmony=triadic&mood=moody',
    )
    const { unmount } = render(<App />)
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Moody' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Lock color #FF0000' }))
    unmount()

    render(<App />)
    expect(screen.getByRole('button', { name: 'Harmony: Triadic' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mood: Moody' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock color #FF0000' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(getUrlParam('harmony')).toBe('triadic')
    expect(getUrlParam('mood')).toBe('moody')
  })
})

describe('responsive layout', () => {
  it('switches between stacked rows and columns on resize, moving pickers into the toolbar', () => {
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 500 })
    try {
      renderWithPalette(3)
      const app = document.querySelector('.app')
      const palette = screen.getByRole('main')
      expect(app).toHaveClass('app--stacked')
      expect(app).toHaveClass('app--compact-pickers')
      expect(palette).toHaveClass('palette--stacked')
      expect(document.querySelector('.shortcut-hint')).toBeNull()
      expect(document.querySelector('.picker-row')).not.toBeNull()
      expect(document.querySelectorAll('.picker-row .style-picker')).toHaveLength(3)
      expect(document.querySelectorAll('.toolbar .style-picker')).toHaveLength(0)
      expect(document.querySelector('.toolbar .btn--generate')).toBeNull()
      const mobileBar = document.querySelector('.mobile-generate-bar')
      expect(mobileBar).not.toBeNull()
      expect(mobileBar?.querySelector('.btn--generate')).not.toBeNull()
      expect(document.querySelector('.stage')?.lastElementChild).toBe(mobileBar)
      expect(document.querySelector('.mobile-generate-bar .btn__generate-label')).toHaveTextContent(
        'Generate',
      )
      expect(document.querySelector('.btn--generate .btn__kbd')).toHaveTextContent('Space')
      expect(screen.getByRole('button', { name: 'Generate' })).toHaveAttribute(
        'aria-keyshortcuts',
        'Space',
      )

      act(() => {
        window.innerWidth = 1200
        window.dispatchEvent(new Event('resize'))
      })
      expect(app).toHaveClass('app--columns')
      expect(app).not.toHaveClass('app--compact-pickers')
      expect(palette).toHaveClass('palette--columns')
      expect(document.querySelector('.shortcut-hint')).toBeNull()
      expect(document.querySelector('.picker-row')).toBeNull()
      expect(document.querySelector('.mobile-generate-bar')).toBeNull()
      expect(document.querySelector('.toolbar .btn--generate')).not.toBeNull()
      expect(document.querySelectorAll('.toolbar .style-picker')).toHaveLength(3)
      expect(screen.getByRole('button', { name: 'Generate' })).toHaveAttribute(
        'title',
        'Generate a new palette (Space)',
      )
      expect(document.querySelector('.btn--generate .btn__kbd')).toHaveTextContent('Space')
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: originalWidth,
      })
    }
  })

  it('generates from the bottom mobile action bar in the compact layout', async () => {
    const user = userEvent.setup()
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 400 })
    try {
      const original = renderWithPalette(3)
      const stage = document.querySelector('.stage')
      const bar = stage?.querySelector('.mobile-generate-bar')
      expect(bar).not.toBeNull()
      const generate = within(bar as HTMLElement).getByRole('button', { name: 'Generate' })
      expect(generate).toHaveClass('btn--generate')
      expect(within(generate).getByText('Generate')).toBeInTheDocument()
      expect(document.querySelector('.toolbar .btn--generate')).toBeNull()

      await user.click(generate)
      expect(getHexes()).not.toEqual(original)
      expect(document.querySelector('.mobile-generate-bar .btn--generate')).toBe(
        screen.getByRole('button', { name: 'Generate' }),
      )
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: originalWidth,
      })
    }
  })

  it('regenerates from a picker in the compact second header row', async () => {
    const user = userEvent.setup()
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 400 })
    try {
      const original = renderWithPalette(3)
      expect(document.querySelector('.topbar')).toHaveClass('topbar--compact-pickers')

      await user.click(screen.getByRole('button', { name: 'Mood: Auto' }))
      const dialog = screen.getByRole('dialog', { name: 'Tone mood' })
      await user.click(within(dialog).getByRole('radio', { name: /^Soft/ }))

      expect(screen.getByRole('button', { name: 'Mood: Soft' })).toBeInTheDocument()
      expect(getHexes()).not.toEqual(original)
      expect(getUrlParam('mood')).toBe('soft')
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: originalWidth,
      })
    }
  })
})
