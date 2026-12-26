import {
  INK_DARK,
  contrastRatio,
  hexToRgb,
  normalizeHex,
  readableInk,
  rgbToHsv,
} from './color'
import { ACHROMATIC_CHROMA, spacingTarget } from './generator'
import {
  HARMONY_OPTIONS,
  MOOD_OPTIONS,
  harmonyOffsets,
  hueJitter,
  type ConcreteHarmony,
  type HarmonyMode,
  type MoodMode,
  type PaletteSettings,
} from './harmonies'
import { deltaEOK, hexToOklch, hueDistance, normalizeHue } from './oklch'

export const WCAG_THRESHOLDS = {
  aaNormal: 4.5,
  aaLarge: 3,
  aaaNormal: 7,
  aaaLarge: 4.5,
} as const

/** OKLab distance below which two colors are flagged as near-duplicates (JND scale). */
export const NEAR_DUPLICATE_DELTA = 0.02

/** Minimum chroma for a color to count as hue-bearing in family coverage. */
const HUE_CHROMA_THRESHOLD = 0.004

const SPACING_EPSILON = 1e-9

export type ContrastTier = 'AAA' | 'AA' | 'AA-Large' | 'Fail'

export interface ContrastPasses {
  normalAA: boolean
  normalAAA: boolean
  largeAA: boolean
  largeAAA: boolean
}

export interface ContrastPairInsight {
  first: number
  second: number
  ratio: number
  passes: ContrastPasses
  tier: ContrastTier
}

export interface SwatchContrastInsight {
  index: number
  hex: string
  vsBlack: number
  vsWhite: number
  recommendedInk: 'dark' | 'light'
  recommendedRatio: number
}

export interface FamilyCoverage {
  harmony: ConcreteHarmony
  covered: number
  total: number
}

export interface PaletteStats {
  count: number
  lightness: { min: number; max: number; average: number }
  averageChroma: number
  chromaticCount: number
  neutralCount: number
  /** Smallest hue arc containing all chromatic colors, in degrees (0–360). */
  hueSpread: number | null
  familyCoverage: FamilyCoverage | null
  minDeltaE: number
  closestPair: { first: number; second: number; deltaE: number } | null
  nearDuplicateThreshold: number
  nearDuplicateCount: number
  nearDuplicatePairs: Array<{ first: number; second: number; deltaE: number }>
  spacing: {
    /** `auto` uses the base (triadic-equivalent) spacing target. */
    harmony: HarmonyMode
    target: number
    passed: boolean
  }
}

export interface SwatchHsvInsight {
  index: number
  hex: string
  /** Hue angle in degrees, 0–360 (0 = red). */
  hue: number
  /** Hue saturation percentage, 0–100. */
  saturation: number
  /** HSV value (brightness) percentage, 0–100. */
  value: number
}

export interface PaletteInsightsData {
  count: number
  colors: string[]
  /** Per-swatch contrast against black/white plus the recommended ink. */
  swatches: SwatchContrastInsight[]
  /** Per-swatch HSV coordinates for the color wheel and value scale. */
  positions: SwatchHsvInsight[]
  /** Symmetric matrix of contrast ratios: matrix[row][column]. */
  matrix: number[][]
  /** Unordered pair breakdown (first < second). */
  pairs: ContrastPairInsight[]
  highest: ContrastPairInsight | null
  lowest: ContrastPairInsight | null
  /** Adjacent pairs (i, i+1) below the 3:1 non-text contrast advisory. */
  adjacentAdvisories: ContrastPairInsight[]
  stats: PaletteStats
}

/**
 * Maps an HSV color onto a square color wheel as percentages (0–100).
 * Hue 0° (red) is at the top and hue increases clockwise; saturation 0% is
 * the center and 100% is the rim.
 */
export function hsvWheelPoint(hue: number, saturation: number): { x: number; y: number } {
  const angle = (normalizeHue(hue) * Math.PI) / 180
  const radius = (Math.min(100, Math.max(0, saturation)) / 100) * 50
  return {
    x: 50 + radius * Math.sin(angle),
    y: 50 - radius * Math.cos(angle),
  }
}

export function contrastPasses(ratio: number): ContrastPasses {
  return {
    normalAA: ratio >= WCAG_THRESHOLDS.aaNormal,
    normalAAA: ratio >= WCAG_THRESHOLDS.aaaNormal,
    largeAA: ratio >= WCAG_THRESHOLDS.aaLarge,
    largeAAA: ratio >= WCAG_THRESHOLDS.aaaLarge,
  }
}

export function contrastTier(ratio: number): ContrastTier {
  if (ratio >= WCAG_THRESHOLDS.aaaNormal) return 'AAA'
  if (ratio >= WCAG_THRESHOLDS.aaNormal) return 'AA'
  if (ratio >= WCAG_THRESHOLDS.aaLarge) return 'AA-Large'
  return 'Fail'
}

export function formatContrastRatio(ratio: number, fractionDigits = 2): string {
  return `${ratio.toFixed(fractionDigits)}:1`
}

export function tierShortLabel(tier: ContrastTier): string {
  switch (tier) {
    case 'AAA':
      return 'AAA'
    case 'AA':
      return 'AA'
    case 'AA-Large':
      return 'AA-L'
    case 'Fail':
      return 'Fail'
  }
}

export function tierLongLabel(tier: ContrastTier): string {
  switch (tier) {
    case 'AAA':
      return 'AAA'
    case 'AA':
      return 'AA'
    case 'AA-Large':
      return 'AA large only'
    case 'Fail':
      return 'Fails AA'
  }
}

const passFail = (passed: boolean) => (passed ? 'pass' : 'fail')

/** Human-readable normal/large text breakdown for a contrast pair. */
export function describeContrastPasses(passes: ContrastPasses): string {
  return `Normal text: AA ${passFail(passes.normalAA)}, AAA ${passFail(passes.normalAAA)}; Large text: AA ${passFail(passes.largeAA)}, AAA ${passFail(passes.largeAAA)}`
}

export function harmonyLabel(mode: HarmonyMode): string {
  return HARMONY_OPTIONS.find((option) => option.id === mode)?.label ?? mode
}

export function moodLabel(mode: MoodMode): string {
  return MOOD_OPTIONS.find((option) => option.id === mode)?.label ?? mode
}

function makePairInsight(first: number, second: number, ratio: number): ContrastPairInsight {
  return {
    first,
    second,
    ratio,
    passes: contrastPasses(ratio),
    tier: contrastTier(ratio),
  }
}

function computeHueSpread(hues: readonly number[]): number | null {
  if (hues.length === 0) return null
  const sorted = [...hues].map(normalizeHue).sort((a, b) => a - b)
  if (sorted.length === 1) return 0
  let largestGap = 0
  for (let index = 0; index < sorted.length; index += 1) {
    const next = index === sorted.length - 1 ? sorted[0] + 360 : sorted[index + 1]
    largestGap = Math.max(largestGap, next - sorted[index])
  }
  return Math.round((360 - largestGap) * 10) / 10
}

/**
 * Measures how many hue families of an explicit harmony are represented.
 * Tries every color/offset combination as the base-hue candidate and keeps
 * the rotation with the best family coverage (then lowest mapping error).
 */
function computeFamilyCoverage(
  hues: readonly number[],
  harmony: ConcreteHarmony,
  colorCount: number,
): FamilyCoverage {
  const offsets = harmonyOffsets(harmony, colorCount)
  const total = offsets.length
  if (hues.length === 0) return { harmony, covered: 0, total }

  const tolerance = hueJitter(harmony, colorCount) * 1.7 + 3
  const bases = new Set<number>()
  for (const hue of hues) {
    for (const offset of offsets) {
      bases.add(Math.round(normalizeHue(hue - offset) * 1000) / 1000)
    }
  }

  let bestCovered = 0
  let bestError = Number.POSITIVE_INFINITY
  for (const base of bases) {
    let covered = 0
    let error = 0
    for (const offset of offsets) {
      const center = normalizeHue(base + offset)
      let nearest = 180
      for (const hue of hues) {
        nearest = Math.min(nearest, hueDistance(hue, center))
      }
      if (nearest <= tolerance) covered += 1
      error += nearest
    }
    if (covered > bestCovered || (covered === bestCovered && error < bestError - 1e-9)) {
      bestCovered = covered
      bestError = error
    }
  }

  return { harmony, covered: bestCovered, total }
}

/**
 * Computes contrast checks (WCAG 2.x) and palette statistics (OKLCH + ΔE_OK)
 * for the current palette and Harmony/Mood settings. Pure and DOM-free.
 */
export function analyzePalette(
  hexes: readonly string[],
  settings: PaletteSettings,
): PaletteInsightsData {
  const colors = hexes.map((hex) => normalizeHex(hex) ?? hex.toUpperCase())
  const count = colors.length
  const oklchColors = colors.map(hexToOklch)
  const positions: SwatchHsvInsight[] = colors.map((hex, index) => {
    const hsv = rgbToHsv(hexToRgb(hex))
    return {
      index,
      hex,
      hue: hsv.h,
      saturation: hsv.s,
      value: hsv.v,
    }
  })

  // Contrast vs black/white and recommended ink per swatch.
  const swatches: SwatchContrastInsight[] = colors.map((hex, index) => {
    const vsBlack = contrastRatio(hex, '#000000')
    const vsWhite = contrastRatio(hex, '#FFFFFF')
    const ink = readableInk(hex)
    const recommendedInk: 'dark' | 'light' = ink === INK_DARK ? 'dark' : 'light'
    return {
      index,
      hex,
      vsBlack,
      vsWhite,
      recommendedInk,
      recommendedRatio: contrastRatio(hex, ink),
    }
  })

  // Full symmetric contrast matrix.
  const matrix: number[][] = colors.map((rowHex) =>
    colors.map((columnHex) => contrastRatio(rowHex, columnHex)),
  )

  const pairs: ContrastPairInsight[] = []
  let highest: ContrastPairInsight | null = null
  let lowest: ContrastPairInsight | null = null
  for (let first = 0; first < count; first += 1) {
    for (let second = first + 1; second < count; second += 1) {
      const pair = makePairInsight(first, second, matrix[first][second])
      pairs.push(pair)
      if (!highest || pair.ratio > highest.ratio) highest = pair
      if (!lowest || pair.ratio < lowest.ratio) lowest = pair
    }
  }

  const adjacentAdvisories: ContrastPairInsight[] = []
  for (let index = 0; index < count - 1; index += 1) {
    const ratio = matrix[index][index + 1]
    if (ratio < WCAG_THRESHOLDS.aaLarge) {
      adjacentAdvisories.push(makePairInsight(index, index + 1, ratio))
    }
  }

  // OKLCH statistics.
  const lightnesses = oklchColors.map((color) => color.l)
  const lightness = {
    min: count > 0 ? Math.min(...lightnesses) : 0,
    max: count > 0 ? Math.max(...lightnesses) : 0,
    average: count > 0 ? lightnesses.reduce((sum, value) => sum + value, 0) / count : 0,
  }
  const averageChroma =
    count > 0 ? oklchColors.reduce((sum, color) => sum + color.c, 0) / count : 0
  const chromatic = oklchColors.filter((color) => color.c >= ACHROMATIC_CHROMA)
  const chromaticHues = chromatic.map((color) => color.h)
  const hueSpread = computeHueSpread(chromaticHues)
  // Family coverage counts near-neutral tones with a discernible hue (e.g. the
  // generator's neutral/paper roles), while pure grays still have no hue family.
  const hueBearingHues = oklchColors
    .filter((color) => color.c >= HUE_CHROMA_THRESHOLD)
    .map((color) => color.h)
  const familyCoverage =
    settings.harmony === 'auto'
      ? null
      : computeFamilyCoverage(hueBearingHues, settings.harmony, count)

  // Perceptual spacing.
  const nearDuplicatePairs: Array<{ first: number; second: number; deltaE: number }> = []
  let closestPair: { first: number; second: number; deltaE: number } | null = null
  for (let first = 0; first < count; first += 1) {
    for (let second = first + 1; second < count; second += 1) {
      const distance = deltaEOK(oklchColors[first], oklchColors[second])
      if (!closestPair || distance < closestPair.deltaE) {
        closestPair = { first, second, deltaE: distance }
      }
      if (distance < NEAR_DUPLICATE_DELTA) {
        nearDuplicatePairs.push({ first, second, deltaE: distance })
      }
    }
  }

  const targetCount = Math.max(2, count)
  const target =
    settings.harmony === 'auto'
      ? spacingTarget(targetCount, 'triadic')
      : spacingTarget(targetCount, settings.harmony)
  const minDeltaE = closestPair?.deltaE ?? 0
  const spacingPassed = closestPair !== null && minDeltaE + SPACING_EPSILON >= target

  const stats: PaletteStats = {
    count,
    lightness,
    averageChroma,
    chromaticCount: chromatic.length,
    neutralCount: count - chromatic.length,
    hueSpread,
    familyCoverage,
    minDeltaE,
    closestPair,
    nearDuplicateThreshold: NEAR_DUPLICATE_DELTA,
    nearDuplicateCount: nearDuplicatePairs.length,
    nearDuplicatePairs,
    spacing: {
      harmony: settings.harmony,
      target,
      passed: spacingPassed,
    },
  }

  return {
    count,
    colors,
    swatches,
    positions,
    matrix,
    pairs,
    highest,
    lowest,
    adjacentAdvisories,
    stats,
  }
}

function swatchLabel(index: number, hex: string): string {
  return `#${index + 1} (${hex})`
}

/** Builds a readable Markdown report for the current insights. */
export function formatInsightsReport(
  data: PaletteInsightsData,
  settings: PaletteSettings,
): string {
  const { stats } = data
  const lines: string[] = []

  lines.push('# Colorslop Palette Insights', '')
  lines.push(`Harmony: ${harmonyLabel(settings.harmony)}`)
  lines.push(`Mood: ${moodLabel(settings.mood)}`)
  lines.push(`Palette (${data.count}): ${data.colors.join(' ')}`, '')

  lines.push('## Color map (HSV)', '')
  for (const position of data.positions) {
    lines.push(
      `- ${swatchLabel(position.index, position.hex)} — Hue ${Math.round(position.hue)}°, Saturation ${Math.round(position.saturation)}%, Value ${Math.round(position.value)}%`,
    )
  }
  lines.push('')

  lines.push('## Contrast (WCAG 2.x)', '')
  if (data.highest) {
    lines.push(
      `Highest contrast: ${swatchLabel(data.highest.first, data.colors[data.highest.first])} vs ${swatchLabel(data.highest.second, data.colors[data.highest.second])} — ${formatContrastRatio(data.highest.ratio)} (${tierLongLabel(data.highest.tier)})`,
    )
    lines.push(`  ${describeContrastPasses(data.highest.passes)}`)
  } else {
    lines.push('Highest contrast: n/a')
  }
  if (data.lowest) {
    lines.push(
      `Lowest contrast: ${swatchLabel(data.lowest.first, data.colors[data.lowest.first])} vs ${swatchLabel(data.lowest.second, data.colors[data.lowest.second])} — ${formatContrastRatio(data.lowest.ratio)} (${tierLongLabel(data.lowest.tier)})`,
    )
    lines.push(`  ${describeContrastPasses(data.lowest.passes)}`)
  } else {
    lines.push('Lowest contrast: n/a')
  }

  lines.push(
    data.adjacentAdvisories.length === 0
      ? 'Adjacent swatch advisories (below 3.00:1 non-text contrast): none'
      : `Adjacent swatch advisories (below 3.00:1 non-text contrast): ${data.adjacentAdvisories
          .map(
            (pair) =>
              `${swatchLabel(pair.first, data.colors[pair.first])} vs ${swatchLabel(pair.second, data.colors[pair.second])} (${formatContrastRatio(pair.ratio)})`,
          )
          .join('; ')}`,
    '',
  )

  lines.push('Per-swatch text contrast:', '')
  lines.push('| Swatch | On black | On white | Recommended text |')
  lines.push('| --- | --- | --- | --- |')
  for (const swatch of data.swatches) {
    const inkLabel = swatch.recommendedInk === 'dark' ? 'Dark text' : 'White text'
    lines.push(
      `| #${swatch.index + 1} ${swatch.hex} | ${formatContrastRatio(swatch.vsBlack)} | ${formatContrastRatio(swatch.vsWhite)} | ${inkLabel} (${formatContrastRatio(swatch.recommendedRatio)}) |`,
    )
  }
  lines.push('')

  lines.push('Contrast matrix (row vs column; ratios in :1):', '', '```text')
  const width = 6
  const header = [' '.repeat(4), ...data.colors.map((_, index) => String(index + 1).padStart(width))].join('')
  lines.push(header)
  data.matrix.forEach((row, index) => {
    lines.push(
      [`${String(index + 1).padStart(2)}  `, ...row.map((ratio) => ratio.toFixed(2).padStart(width))].join(''),
    )
  })
  lines.push('```', '')
  lines.push(
    'Tiers: AAA = ratio >= 7.00:1 (normal AA/AAA, large AA/AAA); AA = 4.50–6.99:1 (normal AA, large AA/AAA); AA-L = 3.00–4.49:1 (large text AA only); Fail = below 3.00:1.',
    '',
  )

  lines.push('## Statistics', '')
  lines.push(
    `- Colors: ${stats.count} (${stats.chromaticCount} chromatic, ${stats.neutralCount} neutral)`,
  )
  lines.push(
    `- Lightness (OKLCH): min ${stats.lightness.min.toFixed(3)}, max ${stats.lightness.max.toFixed(3)}, average ${stats.lightness.average.toFixed(3)}`,
  )
  lines.push(`- Average chroma (OKLCH): ${stats.averageChroma.toFixed(3)}`)
  lines.push(
    stats.hueSpread === null
      ? '- Hue spread: n/a (no chromatic colors)'
      : `- Hue spread: ${stats.hueSpread.toFixed(1)}° (minimal arc of chromatic hues)`,
  )
  if (stats.familyCoverage) {
    const { harmony, covered, total } = stats.familyCoverage
    lines.push(
      `- Hue family coverage (${harmonyLabel(harmony)}): ${covered} of ${total} ${total === 1 ? 'family' : 'families'}`,
    )
  } else {
    lines.push('- Hue family coverage: Auto harmony (evaluated per generation)')
  }
  if (stats.closestPair) {
    lines.push(
      `- Closest pair: ${swatchLabel(stats.closestPair.first, data.colors[stats.closestPair.first])} vs ${swatchLabel(stats.closestPair.second, data.colors[stats.closestPair.second])} — ΔE_OK ${stats.minDeltaE.toFixed(3)}`,
    )
  } else {
    lines.push('- Closest pair: n/a')
  }
  if (stats.nearDuplicateCount === 0) {
    lines.push(
      `- Near-duplicate pairs (ΔE_OK < ${stats.nearDuplicateThreshold.toFixed(3)}): none`,
    )
  } else {
    const closest = stats.nearDuplicatePairs[0]
    lines.push(
      `- Near-duplicate pairs (ΔE_OK < ${stats.nearDuplicateThreshold.toFixed(3)}): ${stats.nearDuplicateCount} (closest ${swatchLabel(closest.first, data.colors[closest.first])} vs ${swatchLabel(closest.second, data.colors[closest.second])} at ${closest.deltaE.toFixed(3)})`,
    )
  }
  const targetLabel =
    stats.spacing.harmony === 'auto' ? 'Auto' : harmonyLabel(stats.spacing.harmony)
  lines.push(
    `- Spacing target (${targetLabel}): ${stats.spacing.target.toFixed(3)} — ${stats.spacing.passed ? 'met' : 'below target'}`,
  )

  return lines.join('\n')
}
