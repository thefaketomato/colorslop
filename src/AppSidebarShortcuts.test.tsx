import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from './App'

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF']
const HEX_BUTTON = /^Edit color #[0-9A-F]{6}$/

function setUrlPalette(colors: string[]): void {
  const token = colors.map((hex) => hex.slice(1)).join('-')
  window.history.replaceState(null, '', `/?palette=${token}`)
}

function renderWithPalette(): void {
  setUrlPalette(BASE_PALETTE)
  render(<App />)
}

function getHexes(): string[] {
  return screen
    .getAllByRole('button', { name: HEX_BUTTON })
    .map((button) => button.textContent ?? '')
}

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
})

describe('Space after closing a right sidebar', () => {
  it.each([
    {
      name: 'insights close button',
      triggerLabel: 'Palette insights',
      panelLabel: 'Palette insights',
      close: async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(
          screen.getByRole('button', { name: 'Close palette insights' }),
        )
      },
    },
    {
      name: 'adjustments Cancel',
      triggerLabel: 'Palette adjustments',
      panelLabel: 'Palette adjustments',
      close: async (user: ReturnType<typeof userEvent.setup>) => {
        const panel = screen.getByRole('complementary', { name: 'Palette adjustments' })
        await user.click(within(panel).getByRole('button', { name: 'Cancel' }))
      },
    },
    {
      name: 'history Escape',
      triggerLabel: 'Palette history',
      panelLabel: 'Palette history',
      close: async (user: ReturnType<typeof userEvent.setup>) => {
        await user.keyboard('{Escape}')
      },
    },
    {
      name: 'favorites close button',
      triggerLabel: 'Palette favorites',
      panelLabel: 'Palette favorites',
      close: async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(
          screen.getByRole('button', { name: 'Close palette favorites' }),
        )
      },
    },
    {
      name: 'color vision close button',
      triggerLabel: 'Color vision: Off',
      panelLabel: 'Color vision simulation',
      close: async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(
          screen.getByRole('button', { name: 'Close color vision simulation' }),
        )
      },
    },
  ])(
    'generates new colors instead of reopening the panel after $name',
    async ({ triggerLabel, panelLabel, close }) => {
      const user = userEvent.setup()
      renderWithPalette()
      const original = getHexes()
      const trigger = screen.getByRole('button', { name: triggerLabel })

      await user.click(trigger)
      const panel = screen.getByRole('complementary', { name: panelLabel })
      expect(panel).toHaveFocus()

      await close(user)
      expect(screen.queryByRole('complementary', { name: panelLabel })).toBeNull()
      expect(trigger).toHaveFocus()
      expect(trigger).toHaveAttribute('aria-expanded', 'false')

      await user.keyboard(' ')
      expect(screen.queryByRole('complementary', { name: panelLabel })).toBeNull()
      expect(trigger).not.toHaveFocus()
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
      const afterFirstSpace = getHexes()
      expect(afterFirstSpace).not.toEqual(original)

      // The guard is one-shot; another Space keeps generating.
      await user.keyboard(' ')
      expect(screen.queryByRole('complementary', { name: panelLabel })).toBeNull()
      expect(getHexes()).not.toEqual(afterFirstSpace)

      // Space still activates the trigger normally when it is focused later.
      trigger.focus()
      await user.keyboard(' ')
      expect(screen.getByRole('complementary', { name: panelLabel })).toBeInTheDocument()
      expect(screen.getByRole('complementary', { name: panelLabel })).toHaveFocus()
    },
  )

  it('clears the one-shot guard when focus leaves the trigger', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const trigger = screen.getByRole('button', { name: 'Palette insights' })

    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'Close palette insights' }))
    expect(trigger).toHaveFocus()

    trigger.blur()
    trigger.focus()
    await user.keyboard(' ')
    expect(screen.getByRole('complementary', { name: 'Palette insights' })).toBeInTheDocument()
  })

  it('generates after closing a sidebar by keyboard-activating its focused trigger', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const trigger = screen.getByRole('button', { name: 'Palette insights' })

    trigger.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('complementary', { name: 'Palette insights' })).toBeInTheDocument()
    trigger.focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('complementary', { name: 'Palette insights' })).toBeNull()
    expect(trigger).toHaveFocus()

    const beforeSpace = getHexes()
    await user.keyboard(' ')
    expect(screen.queryByRole('complementary', { name: 'Palette insights' })).toBeNull()
    expect(trigger).not.toHaveFocus()
    expect(getHexes()).not.toEqual(beforeSpace)
  })

  it('generates after a pointer toolbar toggle closes the panel', async () => {
    const user = userEvent.setup()
    renderWithPalette()
    const original = getHexes()
    const trigger = screen.getByRole('button', { name: 'Palette favorites' })

    await user.click(trigger)
    expect(screen.getByRole('complementary', { name: 'Palette favorites' })).toBeInTheDocument()
    await user.click(trigger)
    expect(screen.queryByRole('complementary', { name: 'Palette favorites' })).toBeNull()

    await user.keyboard(' ')
    expect(screen.queryByRole('complementary', { name: 'Palette favorites' })).toBeNull()
    expect(getHexes()).not.toEqual(original)
  })
})
