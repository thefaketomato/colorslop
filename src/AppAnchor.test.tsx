import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import { ANCHOR_PARAM, HISTORY_STORAGE_KEY, STORAGE_KEY } from './config'

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF', '#808080', '#FFFF00']
const HEX_BUTTON = /^Edit color #[0-9A-F]{6}$/

function setUrlPalette(colors: string[], extra = ''): void {
  const token = colors.map((hex) => hex.slice(1)).join('-')
  window.history.replaceState(null, '', `/?palette=${token}${extra}`)
}

function renderPalette(colors = BASE_PALETTE, extra = ''): void {
  setUrlPalette(colors, extra)
  render(<App />)
}

function getHexes(): string[] {
  return screen
    .getAllByRole('button', { name: HEX_BUTTON })
    .map((button) => button.textContent ?? '')
}

function getAnchorGroup(dialog: HTMLElement): HTMLElement {
  return within(dialog).getByRole('radiogroup', { name: 'Hue anchor' })
}

async function lockHexes(user: ReturnType<typeof userEvent.setup>, hexes: string[]) {
  for (const hex of hexes) {
    await user.click(screen.getByRole('button', { name: `Lock color ${hex}` }))
  }
}

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
})

describe('harmony anchor picker', () => {
  it('explains the default anchor and lists only locked chromatic swatches', async () => {
    const user = userEvent.setup()
    renderPalette()

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    let dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    let anchorGroup = getAnchorGroup(dialog)
    expect(within(anchorGroup).getAllByRole('radio')).toHaveLength(1)
    expect(within(anchorGroup).getByRole('radio', { name: 'Auto' })).toBeChecked()
    expect(
      within(dialog).getByText(
        'No locked chromatic colors. Auto uses a random hue until you lock one.',
      ),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Mood: Auto/ }))

    await lockHexes(user, ['#FF0000', '#00FF00', '#808080'])
    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    anchorGroup = getAnchorGroup(dialog)
    expect(within(anchorGroup).getAllByRole('radio')).toHaveLength(3)
    expect(within(anchorGroup).getByRole('radio', { name: 'Auto' })).toBeChecked()
    expect(
      within(anchorGroup).queryByRole('radio', { name: /Color 4/ }),
    ).not.toBeInTheDocument()
    expect(
      within(anchorGroup).getByRole('radio', { name: 'Color 2 #00FF00' }),
    ).not.toBeChecked()
    expect(
      within(dialog).getByText('Auto uses the first locked chromatic color.'),
    ).toBeInTheDocument()
  })

  it('regenerates unlocked colors around the selected anchor and supports undo/redo', async () => {
    const user = userEvent.setup()
    renderPalette()
    const original = getHexes()
    await lockHexes(user, ['#FF0000', '#00FF00', '#808080'])

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    const dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    await user.click(
      within(getAnchorGroup(dialog)).getByRole('radio', { name: 'Color 2 #00FF00' }),
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: 'Harmony: Auto' })
    expect(trigger).toHaveFocus()

    const generated = getHexes()
    expect(generated[0]).toBe('#FF0000')
    expect(generated[1]).toBe('#00FF00')
    expect(generated[3]).toBe('#808080')
    expect(generated).not.toEqual(original)
    expect(new URLSearchParams(window.location.search).get(ANCHOR_PARAM)).toBe('2')
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')).toMatchObject({
      anchorIndex: 1,
    })
    expect(JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}').entries).toHaveLength(1)
    expect(
      screen.getByRole('group', { name: 'Color 2 of 5: #00FF00, locked, harmony anchor' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('group', { name: /^Color 1 of 5: #FF0000.*harmony anchor/ }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(original)
    expect(new URLSearchParams(window.location.search).get(ANCHOR_PARAM)).toBeNull()
    expect(
      screen.getByRole('group', { name: 'Color 1 of 5: #FF0000, locked, harmony anchor' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Redo last change' }))
    expect(getHexes()).toEqual(generated)
    expect(new URLSearchParams(window.location.search).get(ANCHOR_PARAM)).toBe('2')
    expect(
      screen.getByRole('group', { name: 'Color 2 of 5: #00FF00, locked, harmony anchor' }),
    ).toBeInTheDocument()
  })

  it('returns to Automatic when an explicit anchor is cleared', async () => {
    const user = userEvent.setup()
    renderPalette()
    await lockHexes(user, ['#FF0000', '#00FF00'])

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    let dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    await user.click(
      within(getAnchorGroup(dialog)).getByRole('radio', { name: 'Color 2 #00FF00' }),
    )
    expect(new URLSearchParams(window.location.search).get(ANCHOR_PARAM)).toBe('2')

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    const auto = within(getAnchorGroup(dialog)).getByRole('radio', { name: 'Auto' })
    expect(within(getAnchorGroup(dialog)).getByRole('radio', { name: 'Color 2 #00FF00' })).toBeChecked()
    await user.click(auto)

    expect(new URLSearchParams(window.location.search).get(ANCHOR_PARAM)).toBeNull()
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}').anchorIndex).toBeNull()
    expect(
      screen.getByRole('group', { name: 'Color 1 of 5: #FF0000, locked, harmony anchor' }),
    ).toBeInTheDocument()
  })

  it('falls back to Automatic while the saved anchor is unlocked and restores it when relocked', async () => {
    const user = userEvent.setup()
    renderPalette()
    await lockHexes(user, ['#FF0000', '#00FF00'])

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    let dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    await user.click(
      within(getAnchorGroup(dialog)).getByRole('radio', { name: 'Color 2 #00FF00' }),
    )

    await user.click(screen.getByRole('button', { name: 'Unlock color #00FF00' }))
    expect(
      screen.getByRole('group', { name: 'Color 1 of 5: #FF0000, locked, harmony anchor' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    expect(within(getAnchorGroup(dialog)).getByRole('radio', { name: 'Auto' })).toBeChecked()
    expect(
      within(dialog).getByText(
        'The saved anchor is no longer locked and chromatic, so Auto is active. Auto uses #FF0000, the only locked chromatic color.',
      ),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mood: Auto' }))
    expect(screen.queryByRole('dialog', { name: 'Color harmony' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Lock color #00FF00' }))
    expect(
      screen.getByRole('group', { name: 'Color 2 of 5: #00FF00, locked, harmony anchor' }),
    ).toBeInTheDocument()
  })

  it('selects an anchor from the keyboard and returns to the trigger with a Space generate guard', async () => {
    const user = userEvent.setup()
    renderPalette()
    await lockHexes(user, ['#FF0000', '#00FF00'])

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    const dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    within(getAnchorGroup(dialog)).getByRole('radio', { name: 'Color 2 #00FF00' }).focus()
    await user.keyboard(' ')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: 'Harmony: Auto' })
    expect(trigger).toHaveFocus()
    expect(new URLSearchParams(window.location.search).get(ANCHOR_PARAM)).toBe('2')
    const anchored = getHexes()

    await user.keyboard(' ')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getHexes()).not.toEqual(anchored)
  })

  it('discards a pending adjustment preview when the anchor changes', async () => {
    const user = userEvent.setup()
    renderPalette()
    await lockHexes(user, ['#FF0000', '#00FF00'])
    const original = getHexes()

    await user.click(screen.getByRole('button', { name: 'Palette adjustments' }))
    const panel = screen.getByRole('complementary', { name: 'Palette adjustments' })
    const hue = within(panel).getByRole('slider', { name: 'Hue' })
    fireEvent.change(hue, { target: { value: '90' } })
    expect(getHexes()).not.toEqual(original)
    expect(within(panel).getByText('Preview — not applied yet')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    const dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    await user.click(
      within(getAnchorGroup(dialog)).getByRole('radio', { name: 'Color 2 #00FF00' }),
    )

    // The preview is canceled; the displayed colors are the committed anchor
    // regeneration result, not the pending hue-adjusted palette.
    expect(within(panel).getByRole('slider', { name: 'Hue' })).toHaveValue('0')
    expect(within(panel).getByText('No pending changes')).toBeInTheDocument()
    expect(getHexes()).not.toEqual(original)
  })

  it('keeps all-locked anchor changes settings-only and explains why colors did not change', async () => {
    const user = userEvent.setup()
    renderPalette(['#FF0000', '#00FF00', '#0000FF'])
    await lockHexes(user, ['#FF0000', '#00FF00', '#0000FF'])
    const before = getHexes()

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    const dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    await user.click(
      within(getAnchorGroup(dialog)).getByRole('radio', { name: 'Color 2 #00FF00' }),
    )

    expect(getHexes()).toEqual(before)
    expect(screen.getByRole('status')).toHaveTextContent(
      'All colors are locked. Unlock a color to regenerate.',
    )
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
    expect(new URLSearchParams(window.location.search).get(ANCHOR_PARAM)).toBe('2')
    expect(
      screen.getByRole('group', { name: 'Color 2 of 3: #00FF00, locked, harmony anchor' }),
    ).toBeInTheDocument()
  })
})

describe('harmony anchor persistence and sharing', () => {
  it('restores the selected anchor and locks on reload', async () => {
    const user = userEvent.setup()
    setUrlPalette(BASE_PALETTE)
    const { unmount } = render(<App />)
    await lockHexes(user, ['#FF0000', '#00FF00'])
    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    const dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    await user.click(
      within(getAnchorGroup(dialog)).getByRole('radio', { name: 'Color 2 #00FF00' }),
    )
    const anchoredColors = getHexes()
    unmount()

    render(<App />)
    expect(getHexes()).toEqual(anchoredColors)
    expect(
      screen.getByRole('group', { name: 'Color 2 of 5: #00FF00, locked, harmony anchor' }),
    ).toBeInTheDocument()
  })

  it('opens a shared anchor link unlocked with Automatic active until that swatch is locked', async () => {
    const user = userEvent.setup()
    window.localStorage.clear()
    renderPalette(BASE_PALETTE, `&${ANCHOR_PARAM}=2`)

    expect(getHexes()).toEqual(BASE_PALETTE)
    expect(
      screen.queryByRole('group', { name: /harmony anchor/ }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Harmony: Auto' }))
    const dialog = screen.getByRole('dialog', { name: 'Color harmony' })
    const anchorGroup = getAnchorGroup(dialog)
    expect(within(anchorGroup).getAllByRole('radio')).toHaveLength(1)
    expect(within(anchorGroup).getByRole('radio', { name: 'Auto' })).toBeChecked()
    expect(
      within(dialog).getByText(/The saved anchor is no longer locked and chromatic/),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Mood: Auto/ }))

    await user.click(screen.getByRole('button', { name: 'Lock color #00FF00' }))
    expect(
      screen.getByRole('group', { name: 'Color 2 of 5: #00FF00, locked, harmony anchor' }),
    ).toBeInTheDocument()
  })

  it('drops an invalid URL anchor and keeps unrelated URL params intact', async () => {
    renderPalette(BASE_PALETTE, '&anchor=99&ref=keep')
    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get(ANCHOR_PARAM)).toBeNull()
    })
    expect(new URLSearchParams(window.location.search).get('ref')).toBe('keep')
  })
})
