/**
 * Core palette limits live here so the generator, URL parser, storage and UI
 * all stay in sync when the default count or bounds change.
 */
export const PALETTE_LIMITS = {
  min: 2,
  max: 16,
  default: 5,
} as const

export const PALETTE_PARAM = 'palette'
export const HARMONY_PARAM = 'harmony'
export const MOOD_PARAM = 'mood'
export const ANCHOR_PARAM = 'anchor'
export const STORAGE_KEY = 'colorslop.palette.v1'
export const HISTORY_STORAGE_KEY = 'colorslop.history.v1'
export const HISTORY_LIMIT = 50
export const PALETTE_HISTORY_LIMIT = 100
export const FAVORITES_STORAGE_KEY = 'colorslop.favorites.v1'
export const FAVORITES_LIMIT = 200
export const PREFERENCES_STORAGE_KEY = 'colorslop.preferences.v1'
export const GITHUB_REPO_URL = 'https://github.com/thefaketomato/colorslop'

/**
 * Pre-rename storage keys. Reads fall back to these only when the matching
 * Colorslop key is absent, then migrate the data to the new key.
 */
export const LEGACY_PALETTE_STORAGE_KEY = 'hueshift.palette.v1'
export const LEGACY_HISTORY_STORAGE_KEY = 'hueshift.history.v1'
export const LEGACY_FAVORITES_STORAGE_KEY = 'hueshift.favorites.v1'

/** Below this width a column gets too cramped and the palette switches to rows. */
export const MIN_COLUMN_WIDTH = 66
/** Outer padding and gutter for rounded swatch cards (shared by CSS and drag geometry). */
export const ROUNDED_PALETTE_GAP = 4
/** Phones and very narrow windows always use stacked rows. */
export const STACKED_BREAKPOINT = 640
/** Below this width the harmony/mood pickers move to a second header row. */
export const COMPACT_PICKERS_BREAKPOINT = 560

/** At or above this window width the insights sidebar docks beside the stage. */
export const SIDEBAR_BREAKPOINT = 720
export const SIDEBAR_MIN_WIDTH = 320
export const SIDEBAR_MAX_WIDTH = 400
export const SIDEBAR_WIDTH_RATIO = 0.32
