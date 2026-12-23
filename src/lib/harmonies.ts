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

export type ToneRoleId =
  | 'ink'
  | 'deep'
  | 'dusk'
  | 'core'
  | 'accent'
  | 'soft'
  | 'light'
  | 'neutral'
  | 'paper'

export interface ToneRole {
  id: ToneRoleId
  /** Target perceptual lightness range in OKLCH. */
  lightness: readonly [number, number]
  /** Chroma range as a fraction (0–1) of the sRGB gamut ceiling. */
  chroma: readonly [number, number]
}

/**
 * Curated tone roles spanning true near-black to near-white. Chroma is
 * relative to each lightness/hue gamut ceiling so roles stay comparable
 * across hues; neutral/paper/ink fractions keep those roles quiet enough to
 * act as support or anchor tones.
 */
export const TONE_ROLES: Record<ToneRoleId, ToneRole> = {
  ink: { id: 'ink', lightness: [0.13, 0.24], chroma: [0.05, 0.6] },
  deep: { id: 'deep', lightness: [0.24, 0.37], chroma: [0.35, 0.85] },
  dusk: { id: 'dusk', lightness: [0.38, 0.52], chroma: [0.25, 0.65] },
  core: { id: 'core', lightness: [0.5, 0.66], chroma: [0.45, 0.9] },
  accent: { id: 'accent', lightness: [0.64, 0.8], chroma: [0.75, 1] },
  soft: { id: 'soft', lightness: [0.72, 0.88], chroma: [0.22, 0.55] },
  light: { id: 'light', lightness: [0.86, 0.92], chroma: [0.1, 0.45] },
  neutral: { id: 'neutral', lightness: [0.36, 0.82], chroma: [0, 0.16] },
  paper: { id: 'paper', lightness: [0.93, 0.995], chroma: [0, 0.2] },
}

/**
 * Curated five-tone palettes per mood. Each plan combines an intentional
 * lightness structure (bright anchors, often a deep anchor, limited muddy
 * mid-tones) with chroma hierarchy (quiet support/neutral + focused accents).
 */
export const MOOD_ROLE_PLANS: Record<
  ConcreteMood,
  readonly (readonly ToneRoleId[])[]
> = {
  balanced: [
    ['ink', 'core', 'accent', 'neutral', 'light'],
    ['deep', 'dusk', 'accent', 'neutral', 'light'],
    ['deep', 'core', 'soft', 'accent', 'light'],
    ['dusk', 'core', 'accent', 'neutral', 'paper'],
    ['dusk', 'dusk', 'core', 'accent', 'light'],
    ['dusk', 'neutral', 'soft', 'accent', 'light'],
    ['light', 'soft', 'neutral', 'soft', 'dusk'],
    ['deep', 'dusk', 'accent', 'accent', 'paper'],
  ],
  vivid: [
    ['ink', 'deep', 'core', 'accent', 'paper'],
    ['deep', 'core', 'accent', 'accent', 'light'],
    ['dusk', 'core', 'accent', 'accent', 'light'],
    ['deep', 'dusk', 'accent', 'core', 'paper'],
    ['core', 'accent', 'accent', 'soft', 'light'],
    ['deep', 'core', 'accent', 'soft', 'light'],
  ],
  soft: [
    ['paper', 'light', 'soft', 'accent', 'neutral'],
    ['paper', 'light', 'soft', 'soft', 'dusk'],
    ['light', 'soft', 'neutral', 'accent', 'deep'],
    ['light', 'soft', 'soft', 'neutral', 'accent'],
    ['light', 'soft', 'neutral', 'dusk', 'accent'],
    ['light', 'soft', 'neutral', 'soft', 'dusk'],
  ],
  moody: [
    ['ink', 'deep', 'dusk', 'accent', 'light'],
    ['deep', 'deep', 'core', 'accent', 'paper'],
    ['ink', 'dusk', 'core', 'accent', 'paper'],
    ['ink', 'deep', 'neutral', 'accent', 'light'],
    ['deep', 'dusk', 'neutral', 'soft', 'paper'],
    ['ink', 'deep', 'accent', 'accent', 'light'],
  ],
}

/** Two-, three-, and four-tone recipes keep small palettes structured too. */
const SMALL_MOOD_ROLE_PLANS: Record<
  ConcreteMood,
  Record<2 | 3 | 4, readonly (readonly ToneRoleId[])[]>
> = {
  balanced: {
    2: [['ink', 'light'], ['deep', 'light'], ['deep', 'accent'], ['dusk', 'light'], ['deep', 'soft'], ['dusk', 'paper']],
    3: [['ink', 'accent', 'light'], ['deep', 'core', 'light'], ['deep', 'accent', 'light'], ['dusk', 'neutral', 'paper'], ['core', 'soft', 'accent'], ['ink', 'neutral', 'paper']],
    4: [['ink', 'core', 'accent', 'light'], ['deep', 'accent', 'soft', 'light'], ['dusk', 'neutral', 'accent', 'paper'], ['deep', 'core', 'soft', 'light'], ['core', 'soft', 'neutral', 'light']],
  },
  vivid: {
    2: [['ink', 'accent'], ['deep', 'light'], ['ink', 'light'], ['deep', 'accent'], ['dusk', 'accent']],
    3: [['ink', 'accent', 'light'], ['deep', 'core', 'paper'], ['deep', 'accent', 'light'], ['ink', 'accent', 'accent']],
    4: [['ink', 'deep', 'accent', 'paper'], ['deep', 'core', 'accent', 'light'], ['ink', 'accent', 'accent', 'light'], ['core', 'accent', 'soft', 'light']],
  },
  soft: {
    2: [['paper', 'soft'], ['light', 'accent'], ['light', 'soft'], ['light', 'dusk'], ['paper', 'neutral']],
    3: [['paper', 'soft', 'accent'], ['light', 'soft', 'dusk'], ['light', 'neutral', 'soft'], ['light', 'soft', 'deep'], ['paper', 'light', 'soft']],
    4: [['paper', 'light', 'soft', 'accent'], ['light', 'soft', 'neutral', 'dusk'], ['light', 'soft', 'soft', 'accent'], ['paper', 'light', 'neutral', 'soft']],
  },
  moody: {
    2: [['ink', 'light'], ['deep', 'accent'], ['deep', 'light'], ['ink', 'paper'], ['deep', 'paper']],
    3: [['ink', 'accent', 'light'], ['deep', 'dusk', 'paper'], ['deep', 'core', 'light'], ['deep', 'dusk', 'accent'], ['ink', 'deep', 'paper']],
    4: [['ink', 'deep', 'accent', 'light'], ['ink', 'dusk', 'core', 'paper'], ['deep', 'dusk', 'accent', 'paper'], ['ink', 'deep', 'neutral', 'light']],
  },
}

const MOOD_FILL_ROLES: Record<ConcreteMood, readonly ToneRoleId[]> = {
  balanced: ['core', 'soft', 'neutral', 'dusk', 'accent', 'deep', 'light'],
  vivid: ['core', 'accent', 'deep', 'accent', 'soft', 'dusk'],
  soft: ['soft', 'light', 'neutral', 'soft', 'dusk', 'accent'],
  moody: ['deep', 'dusk', 'core', 'neutral', 'accent', 'deep'],
}

/**
 * Samples one tone-role plan for a palette size. Five-plus palettes start
 * from a curated five-role plan and extend with mood-appropriate support
 * roles; smaller palettes use dedicated compact plans.
 */
export function sampleMoodRoles(
  mood: ConcreteMood,
  count: number,
  random: () => number,
): ToneRoleId[] {
  const total = Math.max(1, Math.floor(count))
  if (total === 1) {
    const single: Record<ConcreteMood, ToneRoleId> = {
      balanced: 'core',
      vivid: 'accent',
      soft: 'soft',
      moody: 'deep',
    }
    return [single[mood]]
  }
  if (total <= 4) {
    const plans = SMALL_MOOD_ROLE_PLANS[mood][total as 2 | 3 | 4]
    return [...plans[Math.floor(random() * plans.length)]]
  }

  const plans = MOOD_ROLE_PLANS[mood]
  const roles = [...plans[Math.floor(random() * plans.length)]]
  const fill = MOOD_FILL_ROLES[mood]
  while (roles.length < total) {
    roles.push(fill[Math.floor(random() * fill.length)])
  }
  return roles
}

/** All roles used by a mood's plans; candidates for adding a fitting color. */
export function moodAdditionRoles(mood: ConcreteMood): ToneRoleId[] {
  const roles = new Set<ToneRoleId>()
  for (const plan of MOOD_ROLE_PLANS[mood]) {
    for (const role of plan) roles.add(role)
  }
  for (const plan of Object.values(SMALL_MOOD_ROLE_PLANS[mood])) {
    for (const rolesForCount of plan) {
      for (const role of rolesForCount) roles.add(role)
    }
  }
  for (const role of MOOD_FILL_ROLES[mood]) roles.add(role)
  return [...roles]
}
