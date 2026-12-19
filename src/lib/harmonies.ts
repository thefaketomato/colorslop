export const HARMONY_MODES = [
  'auto',
  'analogous',
  'complementary',
  'split-complementary',
  'triadic',
  'tetradic',
  'monochromatic',
  'spectrum',
] as const

export type HarmonyMode = (typeof HARMONY_MODES)[number]
export type ConcreteHarmony = Exclude<HarmonyMode, 'auto'>

export const CONCRETE_HARMONIES: readonly ConcreteHarmony[] = [
  'analogous',
  'complementary',
  'split-complementary',
  'triadic',
  'tetradic',
  'monochromatic',
  'spectrum',
]

export const MOOD_MODES = ['auto', 'balanced', 'vivid', 'soft', 'moody'] as const

export type MoodMode = (typeof MOOD_MODES)[number]
export type ConcreteMood = Exclude<MoodMode, 'auto'>

export const CONCRETE_MOODS: readonly ConcreteMood[] = ['balanced', 'vivid', 'soft', 'moody']

export interface PaletteSettings {
  harmony: HarmonyMode
  mood: MoodMode
}

export const DEFAULT_SETTINGS: PaletteSettings = { harmony: 'auto', mood: 'auto' }

export interface HarmonyOption {
  id: HarmonyMode
  label: string
  /** Compact label used on narrow picker buttons. */
  shortLabel: string
  description: string
}

export interface MoodOption {
  id: MoodMode
  label: string
  shortLabel: string
  description: string
}

export const HARMONY_OPTIONS: readonly HarmonyOption[] = [
  {
    id: 'auto',
    label: 'Auto',
    shortLabel: 'Auto',
    description: 'Adapts to locks; varies each time.',
  },
  {
    id: 'analogous',
    label: 'Analogous',
    shortLabel: 'Analogous',
    description: 'Calm, neighboring hues.',
  },
  {
    id: 'complementary',
    label: 'Complementary',
    shortLabel: 'Complementary',
    description: 'Opposite hues, bold contrast.',
  },
  {
    id: 'split-complementary',
    label: 'Split complementary',
    shortLabel: 'Split comp.',
    description: 'Two hues flanking the opposite.',
  },
  {
    id: 'triadic',
    label: 'Triadic',
    shortLabel: 'Triadic',
    description: 'Three evenly spaced hues.',
  },
  {
    id: 'tetradic',
    label: 'Tetradic',
    shortLabel: 'Tetradic',
    description: 'Four hues in a square.',
  },
  {
    id: 'monochromatic',
    label: 'Monochromatic',
    shortLabel: 'Monochromatic',
    description: 'One hue, many tones.',
  },
  {
    id: 'spectrum',
    label: 'Spectrum',
    shortLabel: 'Spectrum',
    description: 'Evenly spaced around the wheel.',
  },
]

export const MOOD_OPTIONS: readonly MoodOption[] = [
  {
    id: 'auto',
    label: 'Auto',
    shortLabel: 'Auto',
    description: 'Varies the tonal plan each time.',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    shortLabel: 'Balanced',
    description: 'Deep, mid, and light tones.',
  },
  {
    id: 'vivid',
    label: 'Vivid',
    shortLabel: 'Vivid',
    description: 'Saturated, bright accents.',
  },
  {
    id: 'soft',
    label: 'Soft',
    shortLabel: 'Soft',
    description: 'Airy, gentle, lower chroma.',
  },
  {
    id: 'moody',
    label: 'Moody',
    shortLabel: 'Moody',
    description: 'Rich, deep, with a bright accent.',
  },
]

const HARMONY_SET: ReadonlySet<string> = new Set(HARMONY_MODES)
const MOOD_SET: ReadonlySet<string> = new Set(MOOD_MODES)

export function isHarmonyMode(value: unknown): value is HarmonyMode {
  return typeof value === 'string' && HARMONY_SET.has(value)
}

export function isMoodMode(value: unknown): value is MoodMode {
  return typeof value === 'string' && MOOD_SET.has(value)
}

/** Weights used when Auto harmony has to roll a concrete scheme. */
export const AUTO_HARMONY_WEIGHTS: Record<ConcreteHarmony, number> = {
  analogous: 1.25,
  complementary: 1.15,
  'split-complementary': 1.05,
  triadic: 1.05,
  tetradic: 0.85,
  monochromatic: 0.8,
  spectrum: 0.9,
}

/** Weights used when Auto mood has to roll a concrete tonal plan. */
export const AUTO_MOOD_WEIGHTS: Record<ConcreteMood, number> = {
  balanced: 0.4,
  vivid: 0.2,
  soft: 0.2,
  moody: 0.2,
}

/**
 * Hue-family centers (degrees relative to the base hue) for a concrete
 * harmony. Colors beyond the number of families reuse families at different
 * tones; the engine handles cycling and assignment.
 */
export function harmonyOffsets(harmony: ConcreteHarmony, colorCount: number): number[] {
  const count = Math.max(1, Math.floor(colorCount))
  switch (harmony) {
    case 'analogous': {
      const familyCount = Math.min(count, 5)
      if (familyCount === 1) return [0]
      const span = familyCount === 2 ? 44 : familyCount === 3 ? 60 : familyCount === 4 ? 72 : 80
      return Array.from(
        { length: familyCount },
        (_, index) => -span / 2 + (span * index) / (familyCount - 1),
      )
    }
    case 'complementary':
      return [0, 180]
    case 'split-complementary':
      return [0, 150, 210]
    case 'triadic':
      return [0, 120, 240]
    case 'tetradic':
      return [0, 90, 180, 270]
    case 'monochromatic':
      return [0]
    case 'spectrum':
      return Array.from({ length: count }, (_, index) => (360 * index) / count)
    default:
      return [0]
  }
}

/** Maximum one-time hue jitter (degrees) applied around a family center. */
export function hueJitter(harmony: ConcreteHarmony, colorCount: number): number {
  const count = Math.max(1, Math.floor(colorCount))
  switch (harmony) {
    case 'analogous':
      return 4
    case 'complementary':
      return 5
    case 'split-complementary':
      return 5
    case 'triadic':
      return 5
    case 'tetradic':
      return 4
    case 'monochromatic':
      return 2
    case 'spectrum':
      return Math.min(14, (360 / count) * 0.16)
    default:
      return 4
  }
}

export type ToneRoleId = 'deep' | 'core' | 'accent' | 'light' | 'muted' | 'soft' | 'dusk'

export interface ToneRole {
  id: ToneRoleId
  /** Target perceptual lightness range in OKLCH. */
  lightness: readonly [number, number]
  /** Chroma range as a fraction (0–1) of the sRGB gamut ceiling. */
  chroma: readonly [number, number]
}

/**
 * Curated tone roles. Chroma is relative to each lightness/hue gamut ceiling,
 * so the same role feels similarly saturated across hues.
 */
export const TONE_ROLES: Record<ToneRoleId, ToneRole> = {
  deep: { id: 'deep', lightness: [0.3, 0.4], chroma: [0.55, 0.8] },
  core: { id: 'core', lightness: [0.56, 0.68], chroma: [0.65, 0.95] },
  accent: { id: 'accent', lightness: [0.68, 0.78], chroma: [0.82, 1] },
  light: { id: 'light', lightness: [0.82, 0.91], chroma: [0.4, 0.62] },
  muted: { id: 'muted', lightness: [0.44, 0.84], chroma: [0.08, 0.22] },
  soft: { id: 'soft', lightness: [0.64, 0.82], chroma: [0.3, 0.52] },
  dusk: { id: 'dusk', lightness: [0.42, 0.54], chroma: [0.45, 0.7] },
}

/**
 * Role decks per mood, ordered so the first few colors already express the
 * mood. Decks cover the full supported palette range (up to 16 colors).
 */
export const TONE_DECKS: Record<ConcreteMood, readonly ToneRoleId[]> = {
  balanced: [
    'core',
    'light',
    'deep',
    'accent',
    'muted',
    'core',
    'soft',
    'deep',
    'light',
    'core',
    'muted',
    'accent',
    'soft',
    'deep',
    'core',
    'light',
  ],
  vivid: [
    'accent',
    'core',
    'accent',
    'core',
    'accent',
    'core',
    'light',
    'accent',
    'core',
    'soft',
    'muted',
    'accent',
    'core',
    'accent',
    'light',
    'core',
  ],
  soft: [
    'soft',
    'light',
    'muted',
    'deep',
    'soft',
    'soft',
    'light',
    'soft',
    'muted',
    'light',
    'soft',
    'deep',
    'soft',
    'light',
    'soft',
    'muted',
  ],
  moody: [
    'deep',
    'light',
    'dusk',
    'core',
    'deep',
    'muted',
    'core',
    'accent',
    'deep',
    'dusk',
    'light',
    'core',
    'deep',
    'muted',
    'dusk',
    'core',
  ],
}

/** Ordered tone roles for a palette of `count` generated colors. */
export function toneDeck(mood: ConcreteMood, count: number): ToneRoleId[] {
  const deck = TONE_DECKS[mood]
  const total = Math.max(1, Math.floor(count))
  return Array.from({ length: total }, (_, index) => deck[index % deck.length])
}

/** Unique tone roles used by a mood; handy when choosing a color to add. */
export function moodRoles(mood: ConcreteMood): ToneRoleId[] {
  return Array.from(new Set(TONE_DECKS[mood]))
}

/**
 * Roles offered when adding a color. Limited to the first six deck entries so
 * an added swatch stays true to the mood (e.g. Vivid only adds accent/core
 * tones instead of a neutral).
 */
export function moodAdditionRoles(mood: ConcreteMood): ToneRoleId[] {
  return Array.from(new Set(TONE_DECKS[mood].slice(0, 6)))
}
