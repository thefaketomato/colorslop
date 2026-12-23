import { describe, expect, it } from 'vitest'
import {
  CONCRETE_HARMONIES,
  CONCRETE_MOODS,
  harmonyOffsets,
  hueJitter,
  type HarmonyMode,
} from './harmonies'
import {
  deltaEOK,
  hexToOklch,
  hueDistance,
  normalizeHue,
  oklchToHex,
  signedAngle,
  type OklchColor,
} from './oklch'
import {
  ACHROMATIC_CHROMA,
  generateAdditionalColor,
  generatePalette,
  spacingTarget,
  type PaletteColorInput,
} from './generator'

const HEX = /^#[0-9A-F]{6}$/

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function unlocked(count: number): PaletteColorInput[] {
  return Array.from({ length: count }, () => ({ hex: '#000000', locked: false }))
}

function lockedHexes(hexes: string[]): PaletteColorInput[] {
  return hexes.map((hex) => ({ hex, locked: true }))
}

function nearestFamilyDistance(hue: number, anchorHue: number, offsets: readonly number[]): number {
  const relative = signedAngle(hue - anchorHue)
  return Math.min(...offsets.map((offset) => Math.abs(signedAngle(relative - signedAngle(offset)))))
}

function hueTolerance(harmony: (typeof CONCRETE_HARMONIES)[number], count: number): number {
  const jitter = hueJitter(harmony, count)
  const drift = Math.max(2, jitter * 0.6)
  return jitter + drift + 3
}

function minPairwiseDeltaE(colors: readonly string[]): number {
  const parsed = colors.map(hexToOklch)
  let minimum = Infinity
  for (let i = 0; i < parsed.length; i += 1) {
    for (let j = i + 1; j < parsed.length; j += 1) {
      minimum = Math.min(minimum, deltaEOK(parsed[i], parsed[j]))
    }
  }
  return minimum
}

describe('generatePalette', () => {
  it('produces valid, unique colors for every harmony, mood, and supported size', () => {
    for (const harmony of CONCRETE_HARMONIES) {
      for (const mood of CONCRETE_MOODS) {
        for (const count of [2, 3, 5, 9, 16]) {
          const result = generatePalette({
            swatches: unlocked(count),
            harmony,
            mood,
            random: seededRandom(count * 31 + mood.length * 7 + harmony.length),
          })
          expect(result.colors).toHaveLength(count)
          expect(result.harmony).toBe(harmony)
          expect(result.mood).toBe(mood)
          for (const hex of result.colors) expect(hex).toMatch(HEX)
          expect(new Set(result.colors).size).toBe(count)
        }
      }
    }
  })

  it('is deterministic for a given random source', () => {
    const first = generatePalette({
      swatches: unlocked(5),
      harmony: 'auto',
      mood: 'auto',
      random: seededRandom(42),
    })
    const second = generatePalette({
      swatches: unlocked(5),
      harmony: 'auto',
      mood: 'auto',
      random: seededRandom(42),
    })
    expect(first).toEqual(second)
  })

  it('keeps generated colors close to the hue families of every explicit harmony', () => {
    const anchor = '#FF0000'
    const anchorHue = hexToOklch(anchor).h
    const total = 6

    for (const harmony of CONCRETE_HARMONIES) {
      const swatches = unlocked(total)
      swatches[2] = { hex: anchor, locked: true }

      const result = generatePalette({
        swatches,
        harmony,
        mood: 'balanced',
        random: seededRandom(9 + harmony.length),
      })
      const offsets = harmonyOffsets(harmony, total)
      const tolerance = hueTolerance(harmony, total)

      expect(result.colors[2]).toBe(anchor)
      result.colors.forEach((hex, index) => {
        if (index === 2) return
        const color = hexToOklch(hex)
        if (color.c < ACHROMATIC_CHROMA) return
        const distance = nearestFamilyDistance(color.h, anchorHue, offsets)
        expect(distance, `${harmony} color ${index}`).toBeLessThanOrEqual(tolerance)
      })
    }
  })

  it('uses the selected explicit anchor for every harmony, mood, and size', () => {
    const selectedHue = hexToOklch('#FF0000').h
    const selectedAnchor = oklchToHex({ l: 0.68, c: 0.16, h: selectedHue })
    const firstLock = oklchToHex({
      l: 0.66,
      c: 0.15,
      h: normalizeHue(selectedHue + 55),
    })
    const anchorHue = hexToOklch(selectedAnchor).h

    for (const harmony of CONCRETE_HARMONIES) {
      for (const mood of CONCRETE_MOODS) {
        for (const count of [2, 3, 5, 9, 16]) {
          const swatches = unlocked(count)
          swatches[0] = { hex: firstLock, locked: true }
          swatches[1] = { hex: selectedAnchor, locked: true }
          const result = generatePalette({
            swatches,
            harmony,
            mood,
            anchorIndex: 1,
            random: seededRandom(31 + harmony.length + mood.length + count),
          })
          const offsets = harmonyOffsets(harmony, count)
          const tolerance = hueTolerance(harmony, count)

          expect(result.colors[0]).toBe(firstLock)
          expect(result.colors[1]).toBe(selectedAnchor)
          result.colors.forEach((hex, index) => {
            if (index < 2) return
            const color = hexToOklch(hex)
            if (color.c < ACHROMATIC_CHROMA) return
            expect(
              nearestFamilyDistance(color.h, anchorHue, offsets),
              `${harmony}/${mood}/${count} color ${index}`,
            ).toBeLessThanOrEqual(tolerance)
          })
        }
      }
    }
  })

  it('keeps Auto harmony aligned to the selected anchor while fitting all locks', () => {
    const selectedHue = hexToOklch('#00AAFF').h
    const selectedAnchor = oklchToHex({ l: 0.66, c: 0.15, h: selectedHue })
    const firstLock = oklchToHex({
      l: 0.62,
      c: 0.16,
      h: normalizeHue(selectedHue + 55),
    })
    const anchorHue = hexToOklch(selectedAnchor).h

    for (let seed = 1; seed <= 8; seed += 1) {
      const swatches = unlocked(5)
      swatches[0] = { hex: firstLock, locked: true }
      swatches[1] = { hex: selectedAnchor, locked: true }
      const result = generatePalette({
        swatches,
        harmony: 'auto',
        mood: 'balanced',
        anchorIndex: 1,
        random: seededRandom(seed * 17),
      })
      const offsets = harmonyOffsets(result.harmony, 5)
      const tolerance = hueTolerance(result.harmony, 5)
      expect(result.colors[0]).toBe(firstLock)
      expect(result.colors[1]).toBe(selectedAnchor)
      for (const hex of result.colors.slice(2)) {
        const color = hexToOklch(hex)
        if (color.c < ACHROMATIC_CHROMA) continue
        expect(
          nearestFamilyDistance(color.h, anchorHue, offsets),
          `seed ${seed} ${result.harmony}`,
        ).toBeLessThanOrEqual(tolerance)
      }
    }
  })

  it('falls back to the first locked chromatic swatch when the explicit anchor is ineligible', () => {
    const lockHue = hexToOklch('#FF0000').h
    const swatches = unlocked(5)
    swatches[0] = { hex: '#FF0000', locked: true }
    swatches[1] = { hex: '#0000FF', locked: false }
    swatches[2] = { hex: '#808080', locked: true }
    const offsets = harmonyOffsets('triadic', 5)
    const tolerance = hueTolerance('triadic', 5)

    for (const anchorIndex of [1, 2]) {
      const result = generatePalette({
        swatches,
        harmony: 'triadic',
        mood: 'balanced',
        anchorIndex,
        random: seededRandom(23 + anchorIndex),
      })
      expect(result.colors[0]).toBe('#FF0000')
      expect(result.colors[1]).toMatch(HEX)
      expect(result.colors[2]).toBe('#808080')
      for (const hex of result.colors.slice(3)) {
        const color = hexToOklch(hex)
        if (color.c < ACHROMATIC_CHROMA) continue
        expect(nearestFamilyDistance(color.h, lockHue, offsets)).toBeLessThanOrEqual(tolerance)
      }
    }
  })

  it('keeps monochromatic hues tightly clustered around a locked anchor', () => {
    const swatches = unlocked(6)
    swatches[0] = { hex: '#3355AA', locked: true }
    const anchorHue = hexToOklch('#3355AA').h

    const result = generatePalette({
      swatches,
      harmony: 'monochromatic',
      mood: 'balanced',
      random: seededRandom(17),
    })

    const chromaticGenerated = result.colors
      .slice(1)
      .map(hexToOklch)
      .filter((color) => color.c >= ACHROMATIC_CHROMA)
    expect(chromaticGenerated.length).toBeGreaterThan(0)
    for (const color of chromaticGenerated) {
      expect(hueDistance(color.h, anchorHue)).toBeLessThanOrEqual(8)
    }
  })

  it('fills unrepresented hue families before reusing occupied ones', () => {
    const anchor = '#FF0000'
    const anchorHue = hexToOklch(anchor).h
    const secondLock = oklchToHex({ l: 0.62, c: 0.16, h: normalizeHue(anchorHue + 120) })
    const swatches = unlocked(5)
    swatches[0] = { hex: anchor, locked: true }
    swatches[4] = { hex: secondLock, locked: true }

    const result = generatePalette({
      swatches,
      harmony: 'triadic',
      mood: 'balanced',
      random: seededRandom(5),
    })
    const offsets = harmonyOffsets('triadic', 5)
    const tolerance = hueTolerance('triadic', 5)
    const occupiedFamilies = new Set<number>()

    for (const hex of result.colors) {
      const color = hexToOklch(hex)
      if (color.c < ACHROMATIC_CHROMA) continue
      const distance = nearestFamilyDistance(color.h, anchorHue, offsets)
      expect(distance).toBeLessThanOrEqual(tolerance)
      const distances = offsets.map((offset) =>
        Math.abs(signedAngle(signedAngle(color.h - anchorHue) - signedAngle(offset))),
      )
      occupiedFamilies.add(distances.indexOf(Math.min(...distances)))
    }

    expect([...occupiedFamilies].sort()).toEqual([0, 1, 2])
  })

  it('Auto picks the harmony that best fits multiple locked hues', () => {
    const anchor = '#FF0000'
    const anchorHue = hexToOklch(anchor).h
    const triadicLock = oklchToHex({ l: 0.62, c: 0.16, h: normalizeHue(anchorHue + 120) })
    const complementaryLock = oklchToHex({ l: 0.62, c: 0.15, h: normalizeHue(anchorHue + 180) })

    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const triadicSwatches = unlocked(5)
      triadicSwatches[0] = { hex: anchor, locked: true }
      triadicSwatches[3] = { hex: triadicLock, locked: true }
      const triadic = generatePalette({
        swatches: triadicSwatches,
        harmony: 'auto',
        mood: 'balanced',
        random: seededRandom(seed),
      })
      expect(triadic.harmony).toBe('triadic')

      const complementarySwatches = unlocked(5)
      complementarySwatches[0] = { hex: anchor, locked: true }
      complementarySwatches[2] = { hex: complementaryLock, locked: true }
      const complementary = generatePalette({
        swatches: complementarySwatches,
        harmony: 'auto',
        mood: 'balanced',
        random: seededRandom(seed),
      })
      expect(['complementary', 'tetradic']).toContain(complementary.harmony)
    }
  })

  it('harmonizes unlocked colors with a single lock in Auto mode', () => {
    const anchor = '#FF0000'
    const anchorHue = hexToOklch(anchor).h

    for (let seed = 1; seed <= 12; seed += 1) {
      const swatches = unlocked(5)
      swatches[0] = { hex: anchor, locked: true }
      const result = generatePalette({
        swatches,
        harmony: 'auto',
        mood: 'balanced',
        random: seededRandom(seed * 13),
      })

      const offsets = harmonyOffsets(result.harmony, 5)
      const tolerance = hueTolerance(result.harmony, 5)
      expect(result.colors[0]).toBe(anchor)
      const chromaticGenerated = result.colors
        .slice(1)
        .map(hexToOklch)
        .filter((color) => color.c >= ACHROMATIC_CHROMA)
      expect(chromaticGenerated.length).toBeGreaterThan(0)
      for (const color of chromaticGenerated) {
        expect(
          nearestFamilyDistance(color.h, anchorHue, offsets),
          `seed ${seed} ${result.harmony}`,
        ).toBeLessThanOrEqual(tolerance)
      }
    }
  })

  it('preserves every locked swatch and generates the others around them', () => {
    const swatches: PaletteColorInput[] = [
      { hex: '#264653', locked: false },
      { hex: '#2A9D8F', locked: true },
      { hex: '#E9C46A', locked: false },
      { hex: '#F4A261', locked: true },
      { hex: '#E76F51', locked: false },
    ]
    const result = generatePalette({
      swatches,
      harmony: 'triadic',
      mood: 'vivid',
      random: seededRandom(77),
    })

    expect(result.colors[1]).toBe('#2A9D8F')
    expect(result.colors[3]).toBe('#F4A261')
    expect(result.colors[0]).toMatch(HEX)
    expect(result.colors[2]).toMatch(HEX)
    expect(result.colors[4]).toMatch(HEX)
    expect(new Set(result.colors).size).toBe(5)
  })

  it('keeps achromatic locks fixed without letting them anchor hue', () => {
    const swatches = unlocked(4)
    swatches[1] = { hex: '#808080', locked: true }
    const result = generatePalette({
      swatches,
      harmony: 'triadic',
      mood: 'balanced',
      random: seededRandom(6),
    })

    expect(result.colors[1]).toBe('#808080')
    expect(result.colors).toHaveLength(4)
    expect(new Set(result.colors).size).toBe(4)
    result.colors.forEach((hex, index) => {
      if (index !== 1) expect(hexToOklch(hex).c).toBeGreaterThan(0.02)
    })
  })

  it('leaves a fully locked palette untouched', () => {
    const swatches = lockedHexes(['#FF0000', '#00FF00', '#0000FF'])
    for (const harmony of ['auto', ...CONCRETE_HARMONIES] as HarmonyMode[]) {
      const result = generatePalette({
        swatches,
        harmony,
        mood: 'moody',
        random: seededRandom(11),
      })
      expect(result.colors).toEqual(['#FF0000', '#00FF00', '#0000FF'])
      expect(result.mood).toBe('moody')
    }
  })

  it('returns an empty palette for empty input', () => {
    const result = generatePalette({
      swatches: [],
      harmony: 'auto',
      mood: 'auto',
      random: seededRandom(1),
    })
    expect(result.colors).toEqual([])
    expect(CONCRETE_HARMONIES).toContain(result.harmony)
    expect(CONCRETE_MOODS).toContain(result.mood)
  })

  it('Auto varies both harmony and mood across generations', () => {
    const harmonies = new Set<string>()
    const moods = new Set<string>()
    for (let seed = 1; seed <= 60; seed += 1) {
      const result = generatePalette({
        swatches: unlocked(5),
        harmony: 'auto',
        mood: 'auto',
        random: seededRandom(seed * 97),
      })
      harmonies.add(result.harmony)
      moods.add(result.mood)
    }
    expect(harmonies.size).toBeGreaterThanOrEqual(6)
    expect(moods.size).toBe(4)
  })

  it('respects palette-wide perceptual spacing targets for unlocked palettes', () => {
    for (const harmony of CONCRETE_HARMONIES) {
      for (const count of [2, 5, 9, 16]) {
        for (let seed = 1; seed <= 3; seed += 1) {
          const result = generatePalette({
            swatches: unlocked(count),
            harmony,
            mood: 'balanced',
            random: seededRandom(seed * 19 + count),
          })
          const target = spacingTarget(count, harmony)
          expect(minPairwiseDeltaE(result.colors), `${harmony} n=${count} seed=${seed}`).toBeGreaterThanOrEqual(
            target * 0.85,
          )
        }
      }
    }
  })
})

describe('mood tone profiles', () => {
  function average(colors: readonly string[], selector: (color: OklchColor) => number): number {
    const values = colors.map((hex) => selector(hexToOklch(hex)))
    return values.reduce((sum, value) => sum + value, 0) / values.length
  }

  function mean(values: number[]): number {
    return values.reduce((sum, value) => sum + value, 0) / values.length
  }

  it('keeps Soft lighter and Moody darker, with Vivid more chromatic than Soft', () => {
    const softLightness: number[] = []
    const moodyLightness: number[] = []
    const softChroma: number[] = []
    const vividChroma: number[] = []

    for (const harmony of CONCRETE_HARMONIES) {
      for (let seed = 1; seed <= 4; seed += 1) {
        const randomFor = (offset: number) =>
          seededRandom(seed * 131 + harmony.length * 17 + offset)
        const soft = generatePalette({
          swatches: unlocked(5),
          harmony,
          mood: 'soft',
          random: randomFor(1),
        })
        const moody = generatePalette({
          swatches: unlocked(5),
          harmony,
          mood: 'moody',
          random: randomFor(2),
        })
        const vivid = generatePalette({
          swatches: unlocked(5),
          harmony,
          mood: 'vivid',
          random: randomFor(3),
        })

        softLightness.push(average(soft.colors, (color) => color.l))
        moodyLightness.push(average(moody.colors, (color) => color.l))
        softChroma.push(average(soft.colors, (color) => color.c))
        vividChroma.push(average(vivid.colors, (color) => color.c))
      }
    }

    expect(mean(softLightness)).toBeGreaterThan(mean(moodyLightness) + 0.08)
    expect(mean(vividChroma)).toBeGreaterThan(mean(softChroma) + 0.025)
  })

  it('gives every mood true bright anchors, dark/light contrast, and quiet colors', () => {
    for (const mood of CONCRETE_MOODS) {
      let brightAnchors = 0
      let quietColors = 0
      let total = 0
      for (const harmony of ['triadic', 'complementary', 'analogous'] as const) {
        for (let seed = 1; seed <= 4; seed += 1) {
          const result = generatePalette({
            swatches: unlocked(5),
            harmony,
            mood,
            random: seededRandom(seed * 71 + harmony.length * 11 + mood.length),
          })
          const colors = result.colors.map(hexToOklch)
          const lightnesses = colors.map((color) => color.l)
          expect(Math.max(...lightnesses)).toBeGreaterThan(0.86)
          expect(Math.max(...lightnesses) - Math.min(...lightnesses)).toBeGreaterThan(0.3)
          total += 1
          if (Math.max(...lightnesses) > 0.9) brightAnchors += 1
          if (Math.min(...colors.map((color) => color.c)) < 0.05) quietColors += 1
        }
      }
      expect(brightAnchors / total, mood).toBeGreaterThanOrEqual(0.7)
      expect(quietColors / total, mood).toBeGreaterThanOrEqual(0.7)
    }
  })

  it('makes Balanced span deep to light and Moody include deep tones plus a bright accent', () => {
    const balanced = generatePalette({
      swatches: unlocked(8),
      harmony: 'triadic',
      mood: 'balanced',
      random: seededRandom(4),
    })
    const balancedLs = balanced.colors.map((hex) => hexToOklch(hex).l)
    expect(Math.min(...balancedLs)).toBeLessThan(0.5)
    expect(Math.max(...balancedLs)).toBeGreaterThan(0.86)
    expect(Math.max(...balancedLs) - Math.min(...balancedLs)).toBeGreaterThan(0.45)

    const moody = generatePalette({
      swatches: unlocked(5),
      harmony: 'triadic',
      mood: 'moody',
      random: seededRandom(4),
    })
    const moodyLs = moody.colors.map((hex) => hexToOklch(hex).l)
    expect(Math.min(...moodyLs)).toBeLessThan(0.35)
    expect(Math.max(...moodyLs)).toBeGreaterThan(0.86)
    expect(moodyLs.filter((lightness) => lightness < 0.56).length).toBeGreaterThanOrEqual(2)

    const vivid = generatePalette({
      swatches: unlocked(5),
      harmony: 'triadic',
      mood: 'vivid',
      random: seededRandom(8),
    })
    const vividLs = vivid.colors.map((hex) => hexToOklch(hex).l)
    expect(Math.max(...vividLs) - Math.min(...vividLs)).toBeGreaterThan(0.45)
  })
})

describe('generateAdditionalColor', () => {
  it('returns a unique valid color for every harmony and mood', () => {
    for (const harmony of CONCRETE_HARMONIES) {
      for (const mood of CONCRETE_MOODS) {
        const base = generatePalette({
          swatches: unlocked(4),
          harmony,
          mood,
          random: seededRandom(harmony.length + mood.length),
        })
        const result = generateAdditionalColor({
          colors: base.colors,
          harmony,
          mood,
          random: seededRandom(31),
        })
        expect(result.hex).toMatch(HEX)
        expect(base.colors).not.toContain(result.hex)
        expect(result.harmony).toBe(harmony)
        expect(result.mood).toBe(mood)
      }
    }
  })

  it('adds a unique color to a 15-color palette in every mode', () => {
    for (const harmony of CONCRETE_HARMONIES) {
      for (const mood of CONCRETE_MOODS) {
        const base = generatePalette({
          swatches: unlocked(15),
          harmony,
          mood,
          random: seededRandom(harmony.length * 3 + mood.length),
        })
        const result = generateAdditionalColor({
          colors: base.colors,
          harmony,
          mood,
          random: seededRandom(123),
        })
        expect(result.hex).toMatch(HEX)
        expect(base.colors).not.toContain(result.hex)
      }
    }
  })

  it('prefers the least-represented hue family for chromatic additions in an explicit harmony', () => {
    const anchorHue = hexToOklch('#FF0000').h
    const colors = [
      oklchToHex({ l: 0.62, c: 0.17, h: anchorHue }),
      oklchToHex({ l: 0.62, c: 0.14, h: normalizeHue(anchorHue + 120) }),
      oklchToHex({ l: 0.76, c: 0.11, h: normalizeHue(anchorHue + 120) }),
      oklchToHex({ l: 0.55, c: 0.15, h: normalizeHue(anchorHue + 240) }),
      '#F7F7F7',
    ]
    const actualAnchor = hexToOklch(colors[0]).h
    const offsets = harmonyOffsets('triadic', colors.length + 1)
    let chromaticChecks = 0

    for (let seed = 1; seed <= 12; seed += 1) {
      const result = generateAdditionalColor({
        colors,
        harmony: 'triadic',
        mood: 'balanced',
        random: seededRandom(seed),
      })
      const added = hexToOklch(result.hex)
      // Neutral additions (paper/ink) are allowed; chromatic additions must
      // come from an unrepresented hue family (not the middle 120° family).
      if (added.c < ACHROMATIC_CHROMA) continue
      chromaticChecks += 1
      const relative = signedAngle(added.h - actualAnchor)
      const distances = offsets.map((offset) => Math.abs(signedAngle(relative - signedAngle(offset))))
      const nearest = distances.indexOf(Math.min(...distances))
      expect(nearest, `seed ${seed}`).not.toBe(1)
      expect(distances[nearest]).toBeLessThanOrEqual(25)
    }
    expect(chromaticChecks).toBeGreaterThan(0)
  })

  it('keeps chromatic additions within the anchored hue for monochromatic palettes', () => {
    const base = generatePalette({
      swatches: lockedHexes(['#264653', '#2A9D8F', '#E9C46A']),
      harmony: 'monochromatic',
      mood: 'balanced',
      random: seededRandom(3),
    })
    const anchorHue = hexToOklch('#264653').h
    const palette = [...base.colors, '#F7F4EF', '#121010']
    let chromaticChecks = 0
    for (let seed = 1; seed <= 12; seed += 1) {
      const added = generateAdditionalColor({
        colors: palette,
        harmony: 'monochromatic',
        mood: 'balanced',
        random: seededRandom(seed),
      })
      const color = hexToOklch(added.hex)
      if (color.c < ACHROMATIC_CHROMA) continue
      chromaticChecks += 1
      expect(hueDistance(color.h, anchorHue)).toBeLessThanOrEqual(9)
    }
    expect(chromaticChecks).toBeGreaterThan(0)
  })

  it('uses an explicit hue anchor for chromatic additions', () => {
    const firstHue = hexToOklch('#FF0000').h
    const selectedHue = hexToOklch('#0000FF').h
    const colors = [
      oklchToHex({ l: 0.64, c: 0.17, h: firstHue }),
      oklchToHex({ l: 0.62, c: 0.16, h: selectedHue }),
      '#F7F7F7',
    ]
    let chromaticChecks = 0
    for (let seed = 1; seed <= 12; seed += 1) {
      const added = generateAdditionalColor({
        colors,
        harmony: 'monochromatic',
        mood: 'balanced',
        anchorIndex: 1,
        random: seededRandom(seed * 7),
      })
      const color = hexToOklch(added.hex)
      if (color.c < ACHROMATIC_CHROMA) continue
      chromaticChecks += 1
      expect(hueDistance(color.h, selectedHue)).toBeLessThanOrEqual(9)
    }
    expect(chromaticChecks).toBeGreaterThan(0)
  })

  it('works with Auto harmony and mood and with a palette of one color', () => {
    const single = generateAdditionalColor({
      colors: ['#FF0000'],
      harmony: 'auto',
      mood: 'auto',
      random: seededRandom(2),
    })
    expect(single.hex).toMatch(HEX)
    expect(single.hex).not.toBe('#FF0000')
    expect(CONCRETE_HARMONIES).toContain(single.harmony)
    expect(CONCRETE_MOODS).toContain(single.mood)
  })
})

describe('spacingTarget', () => {
  it('eases as palettes grow and for tone-limited harmonies', () => {
    expect(spacingTarget(2, 'triadic')).toBeGreaterThan(spacingTarget(5, 'triadic'))
    expect(spacingTarget(5, 'triadic')).toBeGreaterThan(spacingTarget(16, 'triadic'))
    expect(spacingTarget(5, 'monochromatic')).toBeLessThan(spacingTarget(5, 'triadic'))
    expect(spacingTarget(5, 'analogous')).toBeLessThan(spacingTarget(5, 'triadic'))
    expect(spacingTarget(0, 'triadic')).toBe(spacingTarget(1, 'triadic'))
  })
})
