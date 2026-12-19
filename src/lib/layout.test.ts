import { describe, expect, it } from 'vitest'
import { SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from '../config'
import {
  computeSidebarWidth,
  computeStageWidth,
  shouldDockSidebar,
  shouldStackLayout,
  shouldUseCompactPickers,
} from './layout'

describe('shouldStackLayout', () => {
  it('always stacks on phones and very narrow stages', () => {
    expect(shouldStackLayout(320, 2)).toBe(true)
    expect(shouldStackLayout(640, 2)).toBe(true)
    expect(shouldStackLayout(500, 5)).toBe(true)
  })

  it('uses columns for a typical desktop stage', () => {
    expect(shouldStackLayout(1440, 5)).toBe(false)
    expect(shouldStackLayout(1024, 5)).toBe(false)
    expect(shouldStackLayout(650, 9)).toBe(false)
  })

  it('stacks when columns would become too narrow for the color count', () => {
    expect(shouldStackLayout(1024, 16)).toBe(true)
    expect(shouldStackLayout(1000, 16)).toBe(true)
    expect(shouldStackLayout(1100, 16)).toBe(false)
    expect(shouldStackLayout(700, 11)).toBe(true)
    expect(shouldStackLayout(1000, 15)).toBe(false)
  })
})

describe('shouldUseCompactPickers', () => {
  it('moves pickers into the second header row on narrow stages', () => {
    expect(shouldUseCompactPickers(320)).toBe(true)
    expect(shouldUseCompactPickers(470)).toBe(true)
    expect(shouldUseCompactPickers(560)).toBe(true)
  })

  it('keeps pickers inside the toolbar on wider stages', () => {
    expect(shouldUseCompactPickers(561)).toBe(false)
    expect(shouldUseCompactPickers(768)).toBe(false)
    expect(shouldUseCompactPickers(1440)).toBe(false)
  })
})

describe('sidebar layout', () => {
  it('docks the sidebar at and above the breakpoint', () => {
    expect(shouldDockSidebar(320)).toBe(false)
    expect(shouldDockSidebar(719)).toBe(false)
    expect(shouldDockSidebar(720)).toBe(true)
    expect(shouldDockSidebar(1440)).toBe(true)
  })

  it('sizes the docked sidebar between its min and max', () => {
    expect(computeSidebarWidth(500)).toBe(0)
    expect(computeSidebarWidth(719)).toBe(0)
    expect(computeSidebarWidth(720)).toBe(SIDEBAR_MIN_WIDTH)
    expect(computeSidebarWidth(1024)).toBe(328)
    expect(computeSidebarWidth(1200)).toBe(384)
    expect(computeSidebarWidth(1250)).toBe(SIDEBAR_MAX_WIDTH)
    expect(computeSidebarWidth(1920)).toBe(SIDEBAR_MAX_WIDTH)
  })

  it('shrinks the stage by exactly the docked sidebar width', () => {
    expect(computeStageWidth(1440, false)).toBe(1440)
    expect(computeStageWidth(1440, true)).toBe(1040)
    expect(computeStageWidth(1024, true)).toBe(696)
    expect(computeStageWidth(720, true)).toBe(400)
    // Below the docking breakpoint the sidebar overlays as a drawer.
    expect(computeStageWidth(719, true)).toBe(719)
    expect(computeStageWidth(600, true)).toBe(600)
  })

  it('can flip a dense column palette to stacked rows when the sidebar opens', () => {
    const windowWidth = 1024
    const count = 15
    expect(shouldStackLayout(computeStageWidth(windowWidth, false), count)).toBe(false)
    expect(shouldStackLayout(computeStageWidth(windowWidth, true), count)).toBe(true)
    expect(shouldUseCompactPickers(computeStageWidth(720, true))).toBe(true)
  })
})
