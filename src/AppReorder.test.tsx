import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { HISTORY_STORAGE_KEY, PREFERENCES_STORAGE_KEY, STORAGE_KEY } from './config'

const BASE_PALETTE = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF']
const HEX_BUTTON = /^Edit color #[0-9A-F]{6}$/

function setUrlPalette(colors: string[], extra = ''): void {
  const token = colors.map((hex) => hex.slice(1)).join('-')
  window.history.replaceState(null, '', `/?palette=${token}${extra}`)
}

function renderWithPalette(colors: string[], extra = ''): void {
  setUrlPalette(colors, extra)
  render(<App />)
}

function getHexes(): string[] {
  return screen.getAllByRole('button', { name: HEX_BUTTON }).map((button) => button.textContent ?? '')
}

function getUrlParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name)
}

function getSwatchElements(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.swatch'))
}

function setRect(
  element: Element,
  left: number,
  top: number,
  width: number,
  height: number,
): void {
  const rect = {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(rect)
}

function mockColumnRects(): void {
  const palette = document.querySelector('.palette') as HTMLElement
  setRect(palette, 0, 0, 430, 500)
  getSwatchElements().forEach((swatch, index) => {
    setRect(swatch, index * 106, 0, 100, 500)
  })
}

function mockStackedRects(): void {
  const palette = document.querySelector('.palette') as HTMLElement
  setRect(palette, 0, 0, 400, 500)
  getSwatchElements().forEach((swatch, index) => {
    setRect(swatch, 0, index * 106, 400, 100)
  })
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
  vi.restoreAllMocks()
})

describe('swatch reordering', () => {
  it('moves via accessible buttons and keyboard without losing IDs, locks, focus, URL/storage, or undo', async () => {
    const user = userEvent.setup()
    const colors = BASE_PALETTE.slice(0, 4)
    renderWithPalette(colors)
    await user.click(screen.getByRole('button', { name: 'Lock color #00FF00' }))

    const originalFirst = getSwatchElements()[0]
    const moveLeft = screen.getByRole('button', { name: 'Move color #FF0000 left' })
    const moveRight = screen.getByRole('button', { name: 'Move color #FF0000 right' })
    expect(moveLeft).toBeDisabled()
    expect(moveRight).toBeEnabled()
    expect(moveLeft.querySelector('svg')).toHaveClass('lucide-chevron-left')
    expect(moveRight.querySelector('svg')).toHaveClass('lucide-chevron-right')
    expect(moveLeft).toHaveAttribute('title', 'Move left')
    expect(moveRight).toHaveAttribute('title', 'Move right')

    moveRight.focus()
    await user.keyboard('{Enter}')
    expect(getHexes()).toEqual(['#00FF00', '#FF0000', '#0000FF', '#FFFF00'])
    // Same DOM node (stable swatch id) moved with focus kept on its control.
    expect(getSwatchElements()[1]).toBe(originalFirst)
    expect(moveRight).toHaveFocus()
    expect(moveRight).toBeEnabled()
    expect(screen.getByRole('group', { name: 'Color 2 of 4: #FF0000' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock color #00FF00' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    const expected = ['#00FF00', '#FF0000', '#0000FF', '#FFFF00']
    expect(getUrlParam('palette')).toBe(expected.map((hex) => hex.slice(1)).join('-'))
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')
    expect(stored.colors).toEqual(expected)
    expect(stored.locked).toEqual([true, false, false, false])
    const history = JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '{}')
    expect(history.entries[0].colors).toEqual(expected)

    // Undo restores the previous order, locks, URL, and storage as one step.
    await user.click(screen.getByRole('button', { name: 'Undo last change' }))
    expect(getHexes()).toEqual(colors)
    expect(screen.getByRole('button', { name: 'Unlock color #00FF00' })).toBeInTheDocument()
    expect(getUrlParam('palette')).toBe(colors.map((hex) => hex.slice(1)).join('-'))
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}').colors).toEqual(colors)
    expect(screen.getByRole('button', { name: 'Undo last change' })).toBeDisabled()
  })

  it('points move buttons up and down in stacked layout while keeping left/right in columns', async () => {
    const user = userEvent.setup()
    const originalWidth = window.innerWidth
    try {
      const colors = BASE_PALETTE.slice(0, 3)
      setViewportWidth(400)
      renderWithPalette(colors)
      expect(document.querySelector('.palette')).toHaveClass('palette--stacked')
      expect(screen.queryByRole('button', { name: 'Move color #FF0000 left' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Move color #FF0000 right' })).toBeNull()

      const up = screen.getByRole('button', { name: 'Move color #FF0000 up' })
      const down = screen.getByRole('button', { name: 'Move color #FF0000 down' })
      expect(up).toBeDisabled()
      expect(down).toBeEnabled()
      expect(up).toHaveAttribute('title', 'Move up')
      expect(down).toHaveAttribute('title', 'Move down')
      expect(up.querySelector('svg')).toHaveClass('lucide-chevron-up')
      expect(down.querySelector('svg')).toHaveClass('lucide-chevron-down')

      const firstSwatch = getSwatchElements()[0]
      down.focus()
      await user.keyboard('{Enter}')
      expect(getHexes()).toEqual(['#00FF00', '#FF0000', '#0000FF'])
      expect(getSwatchElements()[1]).toBe(firstSwatch)
      expect(screen.getByRole('button', { name: 'Move color #FF0000 down' })).toHaveFocus()
      expect(screen.getByRole('button', { name: 'Move color #FF0000 up' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Move color #FF0000 down' })).toBeEnabled()

      await user.click(screen.getByRole('button', { name: 'Move color #FF0000 up' }))
      expect(getHexes()).toEqual(colors)
      expect(getUrlParam('palette')).toBe(colors.map((hex) => hex.slice(1)).join('-'))
    } finally {
      act(() => setViewportWidth(originalWidth))
    }
  })

  it('supports drag-handle arrow keys and Alt+Arrow shortcuts while preserving focus', async () => {
    const user = userEvent.setup()
    const colors = BASE_PALETTE.slice(0, 4)
    renderWithPalette(colors)

    const handle = screen.getByRole('button', { name: 'Drag to reorder color #FF0000' })
    handle.focus()
    await user.keyboard('{ArrowRight}')
    expect(getHexes()).toEqual(['#00FF00', '#FF0000', '#0000FF', '#FFFF00'])
    expect(handle).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(getHexes()).toEqual(['#00FF00', '#0000FF', '#FF0000', '#FFFF00'])
    expect(handle).toHaveFocus()

    // Alt+Arrow works from another control inside the swatch (e.g. lock).
    const lock = screen.getByRole('button', { name: 'Lock color #FF0000' })
    lock.focus()
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}')
    expect(getHexes()).toEqual(['#00FF00', '#FF0000', '#0000FF', '#FFFF00'])
    expect(lock).toHaveFocus()

    // Boundary moves are no-ops and keep focus on the first swatch's handle.
    const firstHandle = screen.getByRole('button', { name: 'Drag to reorder color #00FF00' })
    firstHandle.focus()
    await user.keyboard('{ArrowLeft}')
    expect(getHexes()).toEqual(['#00FF00', '#FF0000', '#0000FF', '#FFFF00'])
    expect(firstHandle).toHaveFocus()
  })

  it('drags swatches with pointer events, shows a drop indicator, and supports cancel/touch handle rules', () => {
    renderWithPalette(BASE_PALETTE.slice(0, 4))
    mockColumnRects()
    const swatches = getSwatchElements()

    // Touch drags on the swatch body are ignored so stacked palettes can still scroll.
    fireEvent.pointerDown(swatches[0], {
      pointerId: 9,
      button: 0,
      clientX: 50,
      clientY: 50,
      pointerType: 'touch',
    })
    expect(swatches[0]).not.toHaveClass('is-dragging')

    // Mouse drag from the swatch body: first swatch to the end.
    fireEvent.pointerDown(swatches[0], {
      pointerId: 1,
      button: 0,
      clientX: 50,
      clientY: 50,
      pointerType: 'mouse',
    })
    expect(swatches[0]).toHaveClass('is-dragging')
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 390, clientY: 50 })
    const indicator = document.querySelector('.palette__drop-indicator') as HTMLElement
    expect(indicator).not.toBeNull()
    expect(indicator.style.left).toBe('418px')
    expect(indicator.style.top).toBe('12px')
    expect(indicator.style.width).toBe('4px')
    expect(indicator.style.height).toBe('476px')
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 390, clientY: 50 })
    expect(getHexes()).toEqual(['#00FF00', '#0000FF', '#FFFF00', '#FF0000'])
    expect(document.querySelector('.palette__drop-indicator')).toBeNull()
    expect(document.querySelector('.swatch.is-dragging')).toBeNull()

    // Escape cancels an in-progress drag without changing the order or history.
    const historyBefore = window.localStorage.getItem(HISTORY_STORAGE_KEY)
    const current = getSwatchElements()
    fireEvent.pointerDown(current[3], {
      pointerId: 2,
      button: 0,
      clientX: 390,
      clientY: 50,
      pointerType: 'mouse',
    })
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 20, clientY: 50 })
    expect(document.querySelector('.palette__drop-indicator')).not.toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(document.querySelector('.palette__drop-indicator')).toBeNull()
    expect(document.querySelector('.swatch.is-dragging')).toBeNull()
    fireEvent.pointerUp(window, { pointerId: 2, clientX: 20, clientY: 50 })
    expect(getHexes()).toEqual(['#00FF00', '#0000FF', '#FFFF00', '#FF0000'])
    expect(window.localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(historyBefore)

    // Touch drags work from the dedicated handle and drag backwards.
    const handle = screen.getByRole('button', { name: 'Drag to reorder color #FF0000' })
    fireEvent.pointerDown(handle, {
      pointerId: 3,
      button: 0,
      clientX: 390,
      clientY: 50,
      pointerType: 'touch',
    })
    expect(handle.closest('.swatch')).toHaveClass('is-dragging')
    fireEvent.pointerMove(window, { pointerId: 3, clientX: 20, clientY: 50 })
    fireEvent.pointerUp(window, { pointerId: 3, clientX: 20, clientY: 50 })
    expect(getHexes()).toEqual(['#FF0000', '#00FF00', '#0000FF', '#FFFF00'])
  })

  it('drags vertically in stacked layout and restores the original layout width afterwards', () => {
    const originalWidth = window.innerWidth
    try {
      setViewportWidth(400)
      renderWithPalette(BASE_PALETTE.slice(0, 4))
      expect(document.querySelector('.palette')).toHaveClass('palette--stacked')
      expect((document.querySelector('.palette') as HTMLElement).style.getPropertyValue('--palette-gap')).toBe('4px')
      mockStackedRects()
      const swatches = getSwatchElements()
      const handle = screen.getByRole('button', { name: 'Drag to reorder color #FF0000' })
      fireEvent.pointerDown(handle, {
        pointerId: 4,
        button: 0,
        clientX: 200,
        clientY: 50,
        pointerType: 'touch',
      })
      fireEvent.pointerMove(window, { pointerId: 4, clientX: 200, clientY: 390 })
      const indicator = document.querySelector('.palette__drop-indicator') as HTMLElement
      expect(indicator).not.toBeNull()
      expect(indicator.style.left).toBe('12px')
      expect(indicator.style.top).toBe('418px')
      expect(indicator.style.width).toBe('376px')
      expect(indicator.style.height).toBe('4px')
      fireEvent.pointerUp(window, { pointerId: 4, clientX: 200, clientY: 390 })
      expect(getHexes()).toEqual(['#00FF00', '#0000FF', '#FFFF00', '#FF0000'])
      expect(swatches[0]).not.toHaveClass('is-dragging')
    } finally {
      act(() => setViewportWidth(originalWidth))
    }
  })

  it('reorders with the adapted drop-indicator geometry in bar mode', () => {
    window.localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        preferences: {
          colorCount: 5,
          harmony: 'auto',
          mood: 'auto',
          showColorNames: true,
          roundedSwatches: false,
        },
      }),
    )
    renderWithPalette(BASE_PALETTE.slice(0, 4))
    expect(document.querySelector('.palette')).toHaveClass('palette--bars')
    mockColumnRects()
    const swatches = getSwatchElements()
    fireEvent.pointerDown(swatches[0], {
      pointerId: 5,
      button: 0,
      clientX: 50,
      clientY: 50,
      pointerType: 'mouse',
    })
    fireEvent.pointerMove(window, { pointerId: 5, clientX: 390, clientY: 50 })
    const indicator = document.querySelector('.palette__drop-indicator') as HTMLElement
    expect(indicator).not.toBeNull()
    expect(indicator.style.left).toBe('414px')
    expect(indicator.style.top).toBe('2px')
    expect(indicator.style.width).toBe('4px')
    expect(indicator.style.height).toBe('496px')
    fireEvent.pointerUp(window, { pointerId: 5, clientX: 390, clientY: 50 })
    expect(getHexes()).toEqual(['#00FF00', '#0000FF', '#FFFF00', '#FF0000'])
  })

  it('reorders 2-color and 16-color palettes through keyboard/button controls', async () => {
    const user = userEvent.setup()
    const two = ['#112233', '#AABBCC']
    setUrlPalette(two)
    const first = render(<App />)
    await user.click(screen.getByRole('button', { name: 'Move color #112233 right' }))
    expect(getHexes()).toEqual(['#AABBCC', '#112233'])
    expect(getUrlParam('palette')).toBe('AABBCC-112233')
    expect(screen.getByRole('button', { name: 'Move color #112233 right' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move color #AABBCC left' })).toBeDisabled()
    first.unmount()

    const sixteen = Array.from(
      { length: 16 },
      (_, index) => `#${(index + 1).toString(16).padStart(2, '0')}00${(index + 1).toString(16).padStart(2, '0')}`.toUpperCase(),
    )
    setUrlPalette(sixteen)
    render(<App />)
    const lastHex = sixteen[15]
    // 16 colors at the default jsdom width use the dense stacked layout.
    expect(document.querySelector('.palette')).toHaveClass('palette--stacked')
    await user.click(screen.getByRole('button', { name: `Move color ${lastHex} up` }))
    expect(getHexes()[14]).toBe(lastHex)
    expect(getHexes()[15]).toBe(sixteen[14])
    expect(getSwatchElements()).toHaveLength(16)
    expect(getUrlParam('palette')?.split('-')).toHaveLength(16)
  })
})
