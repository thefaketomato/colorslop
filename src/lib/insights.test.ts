import { describe, expect, it } from 'vitest'
import { INK_DARK, INK_LIGHT, contrastRatio, readableInk } from './color'
import { generatePalette, spacingTarget } from './generator'
import {
  NEAR_DUPLICATE_DELTA,
  WCAG_THRESHOLDS,
  analyzePalette,
  contrastPasses,
  contrastTier,
  describeContrastPasses,
  formatContrastRatio,
  formatInsightsReport,
  harmonyLabel,
  hsvWheelPoint,
  moodLabel,
  tierLongLabel,
  tierShortLabel,
} from './insights'

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function unlocked(count: number) {
  return Array.from({ length: count }, () => ({ hex: '#000000', locked: false }))
}

describe('contrast classification helpers', () => {
  it('applies WCAG normal and large text thresholds at their boundaries', () => {
    expect(contrastPasses(21)).toEqual({
      normalAA: true,
      normalAAA: true,
      largeAA: true,
      largeAAA: true,
    })
    expect(contrastPasses(WCAG_THRESHOLDS.aaaNormal)).toEqual({
      normalAA: true,
      normalAAA: true,
      largeAA: true,
      largeAAA: true,
    })
    expect(contrastPasses(6.999)).toEqual({
      normalAA: true,
      normalAAA: false,
      largeAA: true,
      largeAAA: true,
    })
    expect(contrastPasses(WCAG_THRESHOLDS.aaNormal)).toEqual({
      normalAA: true,
      normalAAA: false,
      largeAA: true,
      largeAAA: true,
    })
    expect(contrastPasses(4.499)).toEqual({
      normalAA: false,
      normalAAA: false,
      largeAA: true,
      largeAAA: false,
    })
    expect(contrastPasses(WCAG_THRESHOLDS.aaLarge)).toEqual({
      normalAA: false,
      normalAAA: false,
      largeAA: true,
      largeAAA: false,
    })
    expect(contrastPasses(2.999)).toEqual({
      normalAA: false,
      normalAAA: false,
      largeAA: false,
      largeAAA: false,
    })
  })

  it('maps ratios to tier labels', () => {
    expect(contrastTier(21)).toBe('AAA')
    expect(contrastTier(7)).toBe('AAA')
    expect(contrastTier(6.99)).toBe('AA')
    expect(contrastTier(4.5)).toBe('AA')
    expect(contrastTier(4.49)).toBe('AA-Large')
    expect(contrastTier(3)).toBe('AA-Large')
    expect(contrastTier(2.99)).toBe('Fail')

    expect(tierShortLabel('AAA')).toBe('AAA')
    expect(tierShortLabel('AA')).toBe('AA')
    expect(tierShortLabel('AA-Large')).toBe('AA-L')
    expect(tierShortLabel('Fail')).toBe('Fail')
    expect(tierLongLabel('AA-Large')).toBe('AA large only')
    expect(tierLongLabel('Fail')).toBe('Fails AA')
  })

  it('formats ratios and pass descriptions', () => {
    expect(formatContrastRatio(21)).toBe('21.00:1')
    expect(formatContrastRatio(4.478123)).toBe('4.48:1')
    expect(formatContrastRatio(4.5, 1)).toBe('4.5:1')
    expect(describeContrastPasses(contrastPasses(5))).toBe(
      'Normal text: AA pass, AAA fail; Large text: AA pass, AAA pass',
    )
    expect(describeContrastPasses(contrastPasses(2))).toBe(
      'Normal text: AA fail, AAA fail; Large text: AA fail, AAA fail',
    )
  })

  it('exposes readable labels for modes', () => {
    expect(harmonyLabel('triadic')).toBe('Triadic')
    expect(harmonyLabel('auto')).toBe('Auto')
    expect(moodLabel('moody')).toBe('Moody')
  })
})

describe('analyzePalette', () => {
  it('computes per-swatch contrast, matrix, highest/lowest pairs, and neutral stats', () => {
    const colors = ['#000000', '#FFFFFF']
    const data = analyzePalette(colors, { harmony: 'auto', mood: 'auto' })

    expect(data.count).toBe(2)
    expect(data.colors).toEqual(colors)
    expect(data.swatches[0]).toMatchObject({
      index: 0,
      hex: '#000000',
      recommendedInk: 'light',
    })
    expect(data.swatches[0].vsBlack).toBeCloseTo(1, 6)
    expect(data.swatches[0].vsWhite).toBeCloseTo(21, 6)
    expect(data.swatches[0].recommendedRatio).toBeCloseTo(contrastRatio('#000000', INK_LIGHT), 6)

    expect(data.swatches[1]).toMatchObject({
      index: 1,
      hex: '#FFFFFF',
      recommendedInk: 'dark',
    })
    expect(data.swatches[1].vsBlack).toBeCloseTo(21, 6)
    expect(data.swatches[1].vsWhite).toBeCloseTo(1, 6)
    expect(data.swatches[1].recommendedRatio).toBeCloseTo(contrastRatio('#FFFFFF', INK_DARK), 6)

    expect(data.matrix[0][0]).toBeCloseTo(1, 6)
    expect(data.matrix[1][1]).toBeCloseTo(1, 6)
    expect(data.matrix[0][1]).toBeCloseTo(21, 6)
    expect(data.matrix[1][0]).toBeCloseTo(21, 6)

    expect(data.pairs).toHaveLength(1)
    expect(data.highest).toMatchObject({ first: 0, second: 1, tier: 'AAA' })
    expect(data.highest?.ratio).toBeCloseTo(21, 6)
    expect(data.highest?.passes).toEqual({
      normalAA: true,
      normalAAA: true,
      largeAA: true,
      largeAAA: true,
    })
    // With only one pair it is both the highest and lowest contrast pair.
    expect(data.lowest).toMatchObject({ first: 0, second: 1 })
    expect(data.adjacentAdvisories).toEqual([])

    const { stats } = data
    expect(stats.count).toBe(2)
    expect(stats.lightness.min).toBeCloseTo(0, 6)
    expect(stats.lightness.max).toBeCloseTo(1, 6)
    expect(stats.lightness.average).toBeCloseTo(0.5, 6)
    expect(stats.averageChroma).toBeLessThan(1e-6)
    expect(stats.chromaticCount).toBe(0)
    expect(stats.neutralCount).toBe(2)
    expect(stats.hueSpread).toBeNull()
    expect(stats.familyCoverage).toBeNull()
    expect(stats.closestPair).toMatchObject({ first: 0, second: 1 })
    expect(stats.minDeltaE).toBeCloseTo(1, 2)
    expect(stats.nearDuplicateCount).toBe(0)
    expect(stats.nearDuplicateThreshold).toBe(NEAR_DUPLICATE_DELTA)
    expect(stats.spacing).toEqual({
      harmony: 'auto',
      target: spacingTarget(2, 'triadic'),
      passed: true,
    })
  })

  it('finds the highest and lowest contrast pairs and flags adjacent advisories', () => {
    const colors = ['#000000', '#808080', '#FFFFFF']
    const data = analyzePalette(colors, { harmony: 'triadic', mood: 'balanced' })

    expect(data.pairs).toHaveLength(3)
    expect(data.highest).toMatchObject({ first: 0, second: 2 })
    expect(data.highest?.ratio).toBeCloseTo(21, 6)
    expect(data.highest?.tier).toBe('AAA')

    // #808080 on #FFFFFF is the lowest contrast (non-adjacent matrix pairs included).
    expect(data.lowest).toMatchObject({ first: 1, second: 2, tier: 'AA-Large' })
    expect(data.lowest?.ratio).toBeCloseTo(contrastRatio('#808080', '#FFFFFF'), 6)
    expect(data.lowest?.passes).toEqual({
      normalAA: false,
      normalAAA: false,
      largeAA: true,
      largeAAA: false,
    })

    // Adjacent pairs: #000000/#808080 (~5.3) passes 3:1; #808080/#FFFFFF (~3.95) passes 3:1.
    expect(data.adjacentAdvisories).toEqual([])

    const risky = analyzePalette(['#808080', '#818181', '#000000'], {
      harmony: 'auto',
      mood: 'auto',
    })
    // #808080 vs #818181 is adjacent and below 3:1; #818181 vs #000000 passes 3:1.
    expect(risky.adjacentAdvisories).toHaveLength(1)
    expect(risky.adjacentAdvisories[0]).toMatchObject({ first: 0, second: 1, tier: 'Fail' })
    expect(risky.adjacentAdvisories[0].ratio).toBeLessThan(3)
  })

  it('flags near-duplicates and spacing below the count-aware target', () => {
    const colors = ['#808080', '#818181', '#000000']
    const data = analyzePalette(colors, { harmony: 'monochromatic', mood: 'balanced' })
    const { stats } = data

    expect(stats.closestPair).toEqual({ first: 0, second: 1, deltaE: stats.minDeltaE })
    expect(stats.minDeltaE).toBeLessThan(NEAR_DUPLICATE_DELTA)
    expect(stats.nearDuplicateCount).toBe(1)
    expect(stats.nearDuplicatePairs).toHaveLength(1)
    expect(stats.nearDuplicatePairs[0]).toMatchObject({ first: 0, second: 1 })
    expect(stats.spacing.harmony).toBe('monochromatic')
    expect(stats.spacing.target).toBe(spacingTarget(3, 'monochromatic'))
    expect(stats.spacing.passed).toBe(false)
    expect(stats.spacing.target).toBeGreaterThan(stats.minDeltaE)

    // The same colors against the triadic target fail even more clearly.
    const triadic = analyzePalette(colors, { harmony: 'triadic', mood: 'balanced' })
    expect(triadic.stats.spacing.target).toBe(spacingTarget(3, 'triadic'))
    expect(triadic.stats.spacing.passed).toBe(false)

    // A well-separated palette meets the target and has no near-duplicates.
    const clean = analyzePalette(['#000000', '#FFD166', '#3357FF'], {
      harmony: 'auto',
      mood: 'auto',
    })
    expect(clean.stats.nearDuplicateCount).toBe(0)
    expect(clean.stats.spacing.passed).toBe(true)
    expect(clean.stats.spacing.target).toBe(spacingTarget(3, 'triadic'))
  })

  it('measures hue spread using chromatic colors only', () => {
    const redGreen = analyzePalette(['#FF0000', '#00FF00'], { harmony: 'auto', mood: 'auto' })
    // Hue spread of two colors is the shorter arc between them.
    const spreadTwo = redGreen.stats.hueSpread
    expect(spreadTwo).not.toBeNull()
    expect(spreadTwo as number).toBeGreaterThan(100)
    expect(spreadTwo as number).toBeLessThan(130)
    expect(redGreen.stats.chromaticCount).toBe(2)
    expect(redGreen.stats.neutralCount).toBe(0)

    const withNeutral = analyzePalette(['#FF0000', '#808080', '#00FF00'], {
      harmony: 'auto',
      mood: 'auto',
    })
    expect(withNeutral.stats.chromaticCount).toBe(2)
    expect(withNeutral.stats.neutralCount).toBe(1)
    expect(withNeutral.stats.hueSpread).toBeCloseTo(spreadTwo as number, 5)

    const singleHue = analyzePalette(['#3357FF', '#808080'], { harmony: 'auto', mood: 'auto' })
    expect(singleHue.stats.hueSpread).toBe(0)

    const allNeutral = analyzePalette(['#000000', '#808080', '#FFFFFF'], {
      harmony: 'auto',
      mood: 'auto',
    })
    expect(allNeutral.stats.hueSpread).toBeNull()
    expect(allNeutral.stats.chromaticCount).toBe(0)
  })

  it('computes hue family coverage for explicit harmonies and omits it for Auto', () => {
    const triadicColors = generatePalette({
      swatches: unlocked(5),
      harmony: 'triadic',
      mood: 'balanced',
      random: seededRandom(11),
    }).colors
    const triadic = analyzePalette(triadicColors, { harmony: 'triadic', mood: 'balanced' })
    expect(triadic.stats.familyCoverage).toEqual({ harmony: 'triadic', covered: 3, total: 3 })
    expect(triadic.stats.spacing.target).toBe(spacingTarget(5, 'triadic'))
    expect(triadic.stats.spacing.passed).toBe(
      triadic.stats.minDeltaE + 1e-9 >= spacingTarget(5, 'triadic'),
    )

    const monoColors = generatePalette({
      swatches: unlocked(5),
      harmony: 'monochromatic',
      mood: 'balanced',
      random: seededRandom(7),
    }).colors
    const mono = analyzePalette(monoColors, { harmony: 'monochromatic', mood: 'balanced' })
    expect(mono.stats.familyCoverage).toEqual({ harmony: 'monochromatic', covered: 1, total: 1 })
    expect(mono.stats.spacing.target).toBe(spacingTarget(5, 'monochromatic'))
    expect(mono.stats.hueSpread).not.toBeNull()
    expect(mono.stats.hueSpread as number).toBeLessThan(15)

    const spectrumColors = generatePalette({
      swatches: unlocked(5),
      harmony: 'spectrum',
      mood: 'balanced',
      random: seededRandom(4),
    }).colors
    const spectrum = analyzePalette(spectrumColors, { harmony: 'spectrum', mood: 'balanced' })
    expect(spectrum.stats.familyCoverage).toEqual({ harmony: 'spectrum', covered: 5, total: 5 })

    const auto = analyzePalette(triadicColors, { harmony: 'auto', mood: 'balanced' })
    expect(auto.stats.familyCoverage).toBeNull()
    expect(auto.stats.spacing.harmony).toBe('auto')
    expect(auto.stats.spacing.target).toBe(spacingTarget(5, 'triadic'))

    const neutralExplicit = analyzePalette(['#000000', '#808080'], {
      harmony: 'triadic',
      mood: 'balanced',
    })
    expect(neutralExplicit.stats.familyCoverage).toEqual({
      harmony: 'triadic',
      covered: 0,
      total: 3,
    })
  })

  it('computes per-swatch HSV positions for the color map', () => {
    const data = analyzePalette(
      ['#FF0000', '#00FF00', '#0000FF', '#FFFFFF', '#808080', '#000000'],
      { harmony: 'auto', mood: 'auto' },
    )
    expect(data.positions).toHaveLength(6)
    expect(data.positions[0]).toEqual({
      index: 0,
      hex: '#FF0000',
      hue: 0,
      saturation: 100,
      value: 100,
    })
    expect(data.positions[1]).toMatchObject({ index: 1, hex: '#00FF00', hue: 120, saturation: 100, value: 100 })
    expect(data.positions[2]).toMatchObject({ index: 2, hex: '#0000FF', hue: 240, saturation: 100, value: 100 })
    expect(data.positions[3]).toMatchObject({ hex: '#FFFFFF', saturation: 0, value: 100 })
    expect(data.positions[4].saturation).toBeCloseTo(0, 6)
    expect(data.positions[4].value).toBeCloseTo((128 / 255) * 100, 6)
    expect(data.positions[5]).toMatchObject({ hex: '#000000', saturation: 0, value: 0 })
  })

  it('maps HSV colors onto wheel coordinates', () => {
    const expectPoint = (hue: number, saturation: number, x: number, y: number) => {
      const point = hsvWheelPoint(hue, saturation)
      expect(point.x).toBeCloseTo(x, 6)
      expect(point.y).toBeCloseTo(y, 6)
    }
    // Hue 0 is at the top, increasing clockwise; saturation 100 sits on the rim.
    expectPoint(0, 100, 50, 0)
    expectPoint(90, 100, 100, 50)
    expectPoint(180, 100, 50, 100)
    expectPoint(270, 100, 0, 50)
    expectPoint(360, 100, 50, 0)
    // Saturation 0 is the center regardless of hue; values are clamped.
    expectPoint(0, 0, 50, 50)
    expectPoint(210, 0, 50, 50)
    expectPoint(90, 50, 75, 50)
    expectPoint(0, 200, 50, 0)
    expectPoint(0, -20, 50, 50)
  })

  it('recommends the higher-contrast ink for light and dark swatches', () => {
    const colors = ['#FFD166', '#3357FF', '#FF5733', '#FFFFFF', '#000000']
    const data = analyzePalette(colors, { harmony: 'auto', mood: 'auto' })
    for (const swatch of data.swatches) {
      const ink = readableInk(swatch.hex)
      expect(swatch.recommendedInk).toBe(ink === INK_DARK ? 'dark' : 'light')
      expect(swatch.recommendedRatio).toBeCloseTo(contrastRatio(swatch.hex, ink), 8)
      expect(swatch.recommendedRatio).toBeCloseTo(
        Math.max(contrastRatio(swatch.hex, INK_LIGHT), contrastRatio(swatch.hex, INK_DARK)),
        8,
      )
    }
    expect(data.swatches[0].recommendedInk).toBe('dark')
    expect(data.swatches[1].recommendedInk).toBe('light')
  })

  it('keeps the matrix symmetric with 1.00 diagonals and matching unordered pairs', () => {
    const colors = ['#FF5733', '#33FF57', '#3357FF', '#FFD166', '#7B2CBF']
    const data = analyzePalette(colors, { harmony: 'triadic', mood: 'vivid' })

    for (let row = 0; row < data.count; row += 1) {
      expect(data.matrix[row][row]).toBeCloseTo(1, 6)
      for (let column = 0; column < data.count; column += 1) {
        expect(data.matrix[row][column]).toBeCloseTo(data.matrix[column][row], 10)
        expect(data.matrix[row][column]).toBeGreaterThanOrEqual(1)
        expect(data.matrix[row][column]).toBeLessThanOrEqual(21)
      }
    }
    expect(data.pairs).toHaveLength((data.count * (data.count - 1)) / 2)
    for (const pair of data.pairs) {
      expect(pair.first).toBeLessThan(pair.second)
      expect(pair.ratio).toBeCloseTo(data.matrix[pair.first][pair.second], 10)
      expect(pair.tier).toBe(contrastTier(pair.ratio))
    }
  })
})

describe('formatInsightsReport', () => {
  const settings = { harmony: 'triadic', mood: 'balanced' } as const

  it('produces a readable report with all sections and matrix rows', () => {
    const data = analyzePalette(['#000000', '#808080', '#FFFFFF'], settings)
    const report = formatInsightsReport(data, settings)

    expect(report).toContain('# Colorslop Palette Insights')
    expect(report).toContain('Harmony: Triadic')
    expect(report).toContain('Mood: Balanced')
    expect(report).toContain('Palette (3): #000000 #808080 #FFFFFF')
    expect(report).toContain('## Color map (HSV)')
    expect(report).toContain('- #1 (#000000) — Hue 0°, Saturation 0%, Value 0%')
    expect(report).toContain('- #2 (#808080) — Hue 0°, Saturation 0%, Value 50%')
    expect(report).toContain('- #3 (#FFFFFF) — Hue 0°, Saturation 0%, Value 100%')
    expect(report).toContain('## Contrast (WCAG 2.x)')
    expect(report).toContain('Highest contrast: #1 (#000000) vs #3 (#FFFFFF) — 21.00:1 (AAA)')
    expect(report).toContain('Normal text: AA pass, AAA pass; Large text: AA pass, AAA pass')
    expect(report).toContain('Lowest contrast: #2 (#808080) vs #3 (#FFFFFF)')
    expect(report).toContain('Adjacent swatch advisories (below 3.00:1 non-text contrast): none')
    expect(report).toContain('| Swatch | On black | On white | Recommended text |')
    expect(report).toContain('| #1 #000000 | 1.00:1 | 21.00:1 | White text (21.00:1) |')
    expect(report).toContain('Contrast matrix (row vs column; ratios in :1):')
    expect(report).toContain('```text')
    expect(report).toMatch(/1\s+1\.00\s+5\.\d+\s+21\.00/)
    expect(report).toContain('Tiers: AAA = ratio >= 7.00:1')
    expect(report).toContain('## Statistics')
    expect(report).toContain('- Colors: 3 (0 chromatic, 3 neutral)')
    expect(report).toContain('- Hue spread: n/a (no chromatic colors)')
    expect(report).toContain('- Hue family coverage (Triadic): 0 of 3 families')
    expect(report).toContain('- Closest pair: #2 (#808080) vs #3 (#FFFFFF)')
    expect(report).toContain('- Near-duplicate pairs (ΔE_OK < 0.020): none')
    expect(report).toContain('- Spacing target (Triadic): 0.100 — met')
  })

  it('reports near-duplicates, spacing failures, advisories, and Auto harmony', () => {
    const autoSettings = { harmony: 'auto', mood: 'auto' } as const
    const data = analyzePalette(['#808080', '#818181', '#000000'], autoSettings)
    const report = formatInsightsReport(data, autoSettings)

    expect(report).toContain('Harmony: Auto')
    expect(report).toContain('Mood: Auto')
    expect(report).toContain('Adjacent swatch advisories (below 3.00:1 non-text contrast): #1 (#808080) vs #2 (#818181)')
    expect(report).toContain('- Near-duplicate pairs (ΔE_OK < 0.020): 1 (closest #1 (#808080) vs #2 (#818181)')
    expect(report).toContain('- Hue family coverage: Auto harmony (evaluated per generation)')
    expect(report).toContain('- Spacing target (Auto): 0.100 — below target')
  })
})
