import { describe, expect, it } from 'vitest'
import {
  AUTO_HARMONY_WEIGHTS,
  AUTO_MOOD_WEIGHTS,
  CONCRETE_HARMONIES,
  CONCRETE_MOODS,
  DEFAULT_SETTINGS,
  HARMONY_MODES,
  HARMONY_OPTIONS,
  MOOD_MODES,
  MOOD_OPTIONS,
  MOOD_ROLE_PLANS,
  TONE_ROLES,
  harmonyOffsets,
  hueJitter,
  isHarmonyMode,
  isMoodMode,
  moodAdditionRoles,
  sampleMoodRoles,
  type ToneRoleId,
} from './harmonies'

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

describe('mode metadata', () => {
  it('lists options in the same order as the mode constants', () => {
    expect(HARMONY_OPTIONS.map((option) => option.id)).toEqual([...HARMONY_MODES])
    expect(MOOD_OPTIONS.map((option) => option.id)).toEqual([...MOOD_MODES])
  })

  it('validates mode strings', () => {
    for (const harmony of HARMONY_MODES) expect(isHarmonyMode(harmony)).toBe(true)
    for (const mood of MOOD_MODES) expect(isMoodMode(mood)).toBe(true)

    expect(isHarmonyMode('auto')).toBe(true)
    expect(isHarmonyMode('analogous')).toBe(true)
    expect(isHarmonyMode('triad')).toBe(false)
    expect(isHarmonyMode('')).toBe(false)
    expect(isHarmonyMode(null)).toBe(false)
    expect(isMoodMode('vivid')).toBe(true)
    expect(isMoodMode('pastel')).toBe(false)
    expect(isMoodMode(123)).toBe(false)
  })

  it('has positive weights for every concrete mode', () => {
    expect(Object.keys(AUTO_HARMONY_WEIGHTS).sort()).toEqual([...CONCRETE_HARMONIES].sort())
    expect(Object.keys(AUTO_MOOD_WEIGHTS).sort()).toEqual([...CONCRETE_MOODS].sort())
    for (const weight of [...Object.values(AUTO_HARMONY_WEIGHTS), ...Object.values(AUTO_MOOD_WEIGHTS)]) {
      expect(weight).toBeGreaterThan(0)
    }
  })

  it('defaults both pickers to Auto', () => {
    expect(DEFAULT_SETTINGS).toEqual({ harmony: 'auto', mood: 'auto' })
  })
})

describe('harmonyOffsets', () => {
  it('returns fixed family offsets for classic harmonies', () => {
    expect(harmonyOffsets('complementary', 5)).toEqual([0, 180])
    expect(harmonyOffsets('split-complementary', 5)).toEqual([0, 150, 210])
    expect(harmonyOffsets('triadic', 5)).toEqual([0, 120, 240])
    expect(harmonyOffsets('tetradic', 5)).toEqual([0, 90, 180, 270])
    expect(harmonyOffsets('monochromatic', 5)).toEqual([0])
  })

  it('spreads analogous hues over a widening arc and caps at five families', () => {
    expect(harmonyOffsets('analogous', 1)).toEqual([0])
    expect(harmonyOffsets('analogous', 2)).toEqual([-22, 22])
    expect(harmonyOffsets('analogous', 3)).toEqual([-30, 0, 30])

    const four = harmonyOffsets('analogous', 4)
    expect(four).toHaveLength(4)
    expect(four[0]).toBe(-36)
    expect(four[3]).toBe(36)

    const five = harmonyOffsets('analogous', 5)
    expect(five).toEqual([-40, -20, 0, 20, 40])
    expect(harmonyOffsets('analogous', 16)).toEqual(five)
  })

  it('spaces spectrum hues evenly around the full wheel', () => {
    expect(harmonyOffsets('spectrum', 2)).toEqual([0, 180])
    expect(harmonyOffsets('spectrum', 5)).toEqual([0, 72, 144, 216, 288])

    const sixteen = harmonyOffsets('spectrum', 16)
    expect(sixteen).toHaveLength(16)
    expect(sixteen[1]).toBe(22.5)
    expect(sixteen[15]).toBe(337.5)
  })

  it('clamps counts below one', () => {
    expect(harmonyOffsets('spectrum', 0)).toEqual([0])
    expect(harmonyOffsets('analogous', -3)).toEqual([0])
  })
})

describe('tone roles and mood plans', () => {
  const roleIds = Object.keys(TONE_ROLES) as ToneRoleId[]

  it('defines ordered lightness and chroma ranges plus true extreme roles', () => {
    expect(roleIds.sort()).toEqual([
      'accent',
      'core',
      'deep',
      'dusk',
      'ink',
      'light',
      'neutral',
      'paper',
      'soft',
    ])
    for (const roleId of roleIds) {
      const role = TONE_ROLES[roleId]
      expect(role.id).toBe(roleId)
      expect(role.lightness[0]).toBeGreaterThan(0)
      expect(role.lightness[0]).toBeLessThanOrEqual(role.lightness[1])
      expect(role.lightness[1]).toBeLessThanOrEqual(1)
      expect(role.chroma[0]).toBeGreaterThanOrEqual(0)
      expect(role.chroma[0]).toBeLessThanOrEqual(role.chroma[1])
      expect(role.chroma[1]).toBeLessThanOrEqual(1)
    }
    expect(TONE_ROLES.ink.lightness[0]).toBeLessThanOrEqual(0.16)
    expect(TONE_ROLES.paper.lightness[1]).toBeGreaterThanOrEqual(0.98)
    expect(TONE_ROLES.neutral.chroma[1]).toBeLessThanOrEqual(0.2)
  })

  it('defines curated five-role plans with valid roles for every mood', () => {
    for (const mood of CONCRETE_MOODS) {
      expect(MOOD_ROLE_PLANS[mood].length).toBeGreaterThanOrEqual(5)
      for (const plan of MOOD_ROLE_PLANS[mood]) {
        expect(plan).toHaveLength(5)
        for (const role of plan) expect(roleIds).toContain(role)
      }
    }
  })

  it('gives each mood a distinct tone-plan character', () => {
    const rolesFor = (mood: (typeof CONCRETE_MOODS)[number]) =>
      new Set(MOOD_ROLE_PLANS[mood].flat())

    const balanced = rolesFor('balanced')
    expect(balanced.has('neutral')).toBe(true)
    expect(balanced.has('accent')).toBe(true)
    expect(balanced.has('light')).toBe(true)
    expect(balanced.has('ink')).toBe(true)

    const vivid = rolesFor('vivid')
    expect(vivid.has('accent')).toBe(true)
    expect(vivid.has('core')).toBe(true)
    expect(vivid.has('deep')).toBe(true)

    const soft = rolesFor('soft')
    expect(soft.has('soft')).toBe(true)
    expect(soft.has('light')).toBe(true)
    expect(soft.has('paper')).toBe(true)
    expect(soft.has('neutral')).toBe(true)
    expect(soft.has('ink')).toBe(false)

    const moody = rolesFor('moody')
    expect(moody.has('ink')).toBe(true)
    expect(moody.has('deep')).toBe(true)
    expect(moody.has('dusk')).toBe(true)
    expect(moody.has('paper')).toBe(true)
  })

  it('samples deterministic role lists for every count and mood', () => {
    for (const mood of CONCRETE_MOODS) {
      for (const count of [1, 2, 3, 4, 5, 9, 16]) {
        const first = sampleMoodRoles(mood, count, seededRandom(42 + count))
        const second = sampleMoodRoles(mood, count, seededRandom(42 + count))
        expect(first).toEqual(second)
        expect(first).toHaveLength(Math.max(1, count))
        for (const role of first) expect(roleIds).toContain(role)
      }
      expect(sampleMoodRoles(mood, 0, seededRandom(1))).toHaveLength(1)
      expect(sampleMoodRoles(mood, 5, seededRandom(7))).toEqual(
        expect.arrayContaining([expect.any(String)]),
      )
      expect(MOOD_ROLE_PLANS[mood]).toContainEqual(sampleMoodRoles(mood, 5, seededRandom(3)))
    }
  })

  it('returns unique fitting roles for adding a color', () => {
    for (const mood of CONCRETE_MOODS) {
      const roles = moodAdditionRoles(mood)
      expect(roles.length).toBeGreaterThan(0)
      expect(new Set(roles).size).toBe(roles.length)
      for (const role of roles) expect(roleIds).toContain(role)
    }
    expect(moodAdditionRoles('vivid')).toEqual(expect.arrayContaining(['accent', 'core', 'deep']))
    expect(moodAdditionRoles('balanced')).toEqual(
      expect.arrayContaining(['neutral', 'accent', 'light', 'ink']),
    )
    expect(moodAdditionRoles('soft')).toEqual(
      expect.arrayContaining(['soft', 'light', 'paper', 'neutral']),
    )
    expect(moodAdditionRoles('moody')).toEqual(
      expect.arrayContaining(['ink', 'deep', 'dusk', 'paper']),
    )
  })

  it('keeps hue jitter modest and smaller for monochromatic schemes', () => {
    expect(hueJitter('monochromatic', 5)).toBeLessThan(hueJitter('complementary', 5))
    expect(hueJitter('spectrum', 16)).toBeLessThan(hueJitter('spectrum', 5))
    for (const harmony of CONCRETE_HARMONIES) {
      expect(hueJitter(harmony, 5)).toBeGreaterThan(0)
      expect(hueJitter(harmony, 5)).toBeLessThanOrEqual(14)
    }
  })
})
