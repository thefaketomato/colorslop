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
  TONE_DECKS,
  harmonyOffsets,
  hueJitter,
  isHarmonyMode,
  isMoodMode,
  moodAdditionRoles,
  moodRoles,
  toneDeck,
} from './harmonies'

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

describe('tone roles and decks', () => {
  it('covers the full supported palette range with every mood deck', () => {
    for (const mood of CONCRETE_MOODS) {
      expect(TONE_DECKS[mood]).toHaveLength(16)
      expect(toneDeck(mood, 5)).toEqual(TONE_DECKS[mood].slice(0, 5))
      expect(toneDeck(mood, 16)).toHaveLength(16)
      expect(toneDeck(mood, 0)).toHaveLength(1)
    }
  })

  it('expresses each mood through its leading roles', () => {
    expect(toneDeck('balanced', 3)).toEqual(['core', 'light', 'deep'])
    expect(toneDeck('vivid', 3).every((role) => role === 'accent' || role === 'core')).toBe(true)
    expect(toneDeck('soft', 2)).toEqual(['soft', 'light'])
    expect(toneDeck('moody', 2)).toEqual(['deep', 'light'])
  })

  it('lists unique roles per mood', () => {
    expect(moodRoles('balanced').sort()).toEqual(['accent', 'core', 'deep', 'light', 'muted', 'soft'])
    expect(moodRoles('vivid')).toContain('accent')
    expect(moodRoles('soft')).toContain('soft')
    expect(moodRoles('moody')).toContain('dusk')
  })

  it('limits add-color roles to the leading roles of each mood', () => {
    expect(moodAdditionRoles('vivid')).toEqual(['accent', 'core'])
    expect(moodAdditionRoles('soft')).toEqual(['soft', 'light', 'muted', 'deep'])
    expect(moodAdditionRoles('balanced')).toEqual(['core', 'light', 'deep', 'accent', 'muted'])
    expect(moodAdditionRoles('moody')).toEqual(['deep', 'light', 'dusk', 'core', 'muted'])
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
