import {
  COMPACT_PICKERS_BREAKPOINT,
  MIN_COLUMN_WIDTH,
  SIDEBAR_BREAKPOINT,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_WIDTH_RATIO,
  STACKED_BREAKPOINT,
} from '../config'

/**
 * Columns are used when every swatch keeps a comfortable minimum width;
 * otherwise the palette switches to stacked rows. Phones always stack.
 * `stageWidth` is the width available to the palette (window minus docked
 * insights sidebar), so the layout reacts when the sidebar opens.
 */
export function shouldStackLayout(stageWidth: number, colorCount: number): boolean {
  if (stageWidth <= STACKED_BREAKPOINT) return true
  return stageWidth / Math.max(1, colorCount) < MIN_COLUMN_WIDTH
}

/** On narrow stages the harmony/mood pickers move to a second header row. */
export function shouldUseCompactPickers(stageWidth: number): boolean {
  return stageWidth <= COMPACT_PICKERS_BREAKPOINT
}

/** Whether the insights sidebar participates in layout (vs. overlay drawer). */
export function shouldDockSidebar(windowWidth: number): boolean {
  return windowWidth >= SIDEBAR_BREAKPOINT
}

/**
 * Width reserved for a docked insights sidebar, or 0 when the window is too
 * narrow and the sidebar is shown as a fixed right drawer instead.
 */
export function computeSidebarWidth(windowWidth: number): number {
  if (!shouldDockSidebar(windowWidth)) return 0
  const scaled = windowWidth * SIDEBAR_WIDTH_RATIO
  return Math.round(Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, scaled)))
}

/** Horizontal space available to the palette/header stage. */
export function computeStageWidth(windowWidth: number, insightsOpen: boolean): number {
  const reserved = insightsOpen ? computeSidebarWidth(windowWidth) : 0
  return Math.max(0, windowWidth - reserved)
}
