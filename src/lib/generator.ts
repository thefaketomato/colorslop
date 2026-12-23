import {
  ACHROMATIC_CHROMA,
  isValidAnchorIndex,
  resolveHarmonyAnchor,
} from './anchor'
import {
  AUTO_HARMONY_WEIGHTS,
  AUTO_MOOD_WEIGHTS,
  CONCRETE_HARMONIES,
  TONE_ROLES,
  harmonyOffsets,
  hueJitter,
  moodAdditionRoles,
  sampleMoodRoles,
  type ConcreteHarmony,
  type ConcreteMood,
  type HarmonyMode,
  type MoodMode,
  type ToneRole,
  type ToneRoleId,
} from './harmonies'
import {
  chromaFromFraction,
  deltaEOK,
  hexToOklch,
  normalizeHue,
  oklchToHex,
  signedAngle,
  type OklchColor,
} from './oklch'

export type RandomSource = () => number

export interface PaletteColorInput {
  hex: string
  locked: boolean
}

export { ACHROMATIC_CHROMA } from './anchor'

export interface GeneratePaletteOptions {
  swatches: readonly PaletteColorInput[]
  harmony: HarmonyMode
  mood: MoodMode
  /** Explicit row index whose locked chromatic hue anchors the harmony. */
  anchorIndex?: number | null
  random?: RandomSource
}

export interface PaletteGenerationResult {
  /** Next color for every slot; locked slots keep their original hex. */
  colors: string[]
  /** The concrete harmony that was used (resolved when mode is `auto`). */
  harmony: ConcreteHarmony
  /** The concrete mood that was used (resolved when mode is `auto`). */
  mood: ConcreteMood
}

export interface GenerateAdditionalColorOptions {
  colors: readonly string[]
  harmony: HarmonyMode
  mood: MoodMode
  /** Explicit hue-reference row index; other rows remain valid hue anchors. */
  anchorIndex?: number | null
  random?: RandomSource
}

export interface AdditionalColorResult {
  hex: string
  harmony: ConcreteHarmony
  mood: ConcreteMood
}

interface ParsedEntry {
  hex: string
  locked: boolean
  oklch: OklchColor
  chromatic: boolean
}

interface Candidate {
  hex: string
  color: OklchColor
  distance: number
}

const MAX_SPACING_ATTEMPTS = 40
const FALLBACK_ATTEMPTS = 160
const FAMILY_MATCH_TOLERANCE = 30
const AUTO_FIT_TOLERANCE = 64

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const range = (random: RandomSource, min: number, max: number) => min + random() * (max - min)

function shuffle<T>(items: readonly T[], random: RandomSource): T[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[result[index], result[swapIndex]] = [result[swapIndex], result[index]]
  }
  return result
}

function pickWeighted<K extends string>(weights: Record<K, number>, random: RandomSource): K {
  const entries = Object.entries(weights) as [K, number][]
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0)
  let roll = random() * total
  for (const [key, weight] of entries) {
    roll -= weight
    if (roll < 0) return key
  }
  return entries[entries.length - 1][0]
}

/**
 * Mean squared hue error of a locked-color set against a harmony's family
 * centers (degrees²). Used by Auto to pick the scheme that fits locks best.
 */
function harmonyFitError(
  harmony: ConcreteHarmony,
  lockedHues: readonly number[],
  anchorHue: number,
  totalCount: number,
): number {
  const centers = harmonyOffsets(harmony, totalCount).map(signedAngle)
  let sum = 0
  for (const hue of lockedHues) {
    const relative = signedAngle(hue - anchorHue)
    let nearest = 180
    for (const center of centers) {
      nearest = Math.min(nearest, Math.abs(signedAngle(relative - center)))
    }
    sum += nearest * nearest
  }
  return lockedHues.length > 0 ? sum / lockedHues.length : 0
}

function resolveHarmony(
  mode: HarmonyMode,
  lockedHues: readonly number[],
  anchorHue: number,
  totalCount: number,
  random: RandomSource,
): ConcreteHarmony {
  if (mode !== 'auto') return mode

  // With zero or one chromatic lock, every harmony fits equally well; roll a
  // weighted surprise instead of always favoring the same scheme.
  if (lockedHues.length < 2) {
    return pickWeighted(AUTO_HARMONY_WEIGHTS, random)
  }

  const scored = CONCRETE_HARMONIES.map((harmony) => ({
    harmony,
    error: harmonyFitError(harmony, lockedHues, anchorHue, totalCount),
  }))
  const bestError = Math.min(...scored.map((entry) => entry.error))
  const fitting = scored.filter((entry) => entry.error <= bestError + AUTO_FIT_TOLERANCE)

  const weights = {} as Record<ConcreteHarmony, number>
  for (const entry of fitting) {
    weights[entry.harmony] = AUTO_HARMONY_WEIGHTS[entry.harmony]
  }
  return pickWeighted(weights, random)
}

function resolveMood(mood: MoodMode, random: RandomSource): ConcreteMood {
  return mood === 'auto' ? pickWeighted(AUTO_MOOD_WEIGHTS, random) : mood
}

/** Counts how many existing hues already occupy each hue family. */
function computeFamilyLoads(
  offsets: readonly number[],
  anchorHue: number,
  chromaticHues: readonly number[],
): number[] {
  const signedCenters = offsets.map(signedAngle)
  const loads = offsets.map(() => 0)

  for (const hue of chromaticHues) {
    const relative = signedAngle(hue - anchorHue)
    let nearestIndex = -1
    let nearestDistance = 180
    signedCenters.forEach((center, index) => {
      const distance = Math.abs(signedAngle(relative - center))
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestIndex = index
      }
    })
    if (nearestIndex >= 0 && nearestDistance <= FAMILY_MATCH_TOLERANCE) {
      loads[nearestIndex] += 1
    }
  }
  return loads
}

/**
 * Orders hue families for the unlocked slots: least-represented families
 * first, shuffled within equal loads, then further shuffled rounds.
 */
function orderFamilies(
  count: number,
  offsets: readonly number[],
  loads: readonly number[],
  random: RandomSource,
): number[] {
  const sequence: number[] = []
  const allIndices = offsets.map((_, index) => index)
  while (sequence.length < count) {
    const round = shuffle(allIndices, random).sort((a, b) => loads[a] - loads[b])
    sequence.push(...round)
  }
  return sequence.slice(0, count)
}

function sampleRoleCandidate(
  role: ToneRole,
  hue: number,
  random: RandomSource,
): { hex: string; color: OklchColor } {
  const lightness = clamp(range(random, role.lightness[0], role.lightness[1]), 0.1, 1)
  const fraction = range(random, role.chroma[0], role.chroma[1])
  const chroma = chromaFromFraction(lightness, hue, fraction)
  const hex = oklchToHex({ l: lightness, c: chroma, h: normalizeHue(hue) })
  return { hex, color: hexToOklch(hex) }
}

function minDistanceTo(color: OklchColor, placed: readonly OklchColor[]): number {
  let minimum = Infinity
  for (const other of placed) {
    const distance = deltaEOK(color, other)
    if (distance < minimum) minimum = distance
  }
  return minimum
}

function sampleUniqueFallback(
  hue: number,
  placed: readonly OklchColor[],
  usedHex: ReadonlySet<string>,
  hueDrift: number,
  random: RandomSource,
): Candidate | null {
  for (let attempt = 0; attempt < FALLBACK_ATTEMPTS; attempt += 1) {
    const lightness = range(random, 0.15, 0.995)
    const fraction = range(random, 0, 0.85)
    const colorHue = normalizeHue(hue + range(random, -hueDrift, hueDrift))
    const chroma = chromaFromFraction(lightness, colorHue, fraction)
    const hex = oklchToHex({ l: lightness, c: chroma, h: colorHue })
    if (usedHex.has(hex)) continue
    const color = hexToOklch(hex)
    return { hex, color, distance: minDistanceTo(color, placed) }
  }
  return null
}

/**
 * Finds the best color for a target (hue family + tone role), retrying with
 * small jitter until it clears the perceptual spacing target. If the spacing
 * target is unreachable, the most distinct candidate seen is used instead.
 */
function realizeTarget(
  role: ToneRole,
  targetHue: number,
  placed: readonly OklchColor[],
  usedHex: ReadonlySet<string>,
  spacing: number,
  hueDrift: number,
  random: RandomSource,
): Candidate | null {
  let best: Candidate | null = null

  for (let attempt = 0; attempt < MAX_SPACING_ATTEMPTS; attempt += 1) {
    const hue =
      attempt === 0
        ? targetHue
        : normalizeHue(targetHue + range(random, -hueDrift, hueDrift))
    const sampled = sampleRoleCandidate(role, hue, random)
    if (usedHex.has(sampled.hex)) continue

    const distance = minDistanceTo(sampled.color, placed)
    if (!best || distance > best.distance) {
      best = { ...sampled, distance }
    }
    if (distance >= spacing) return best
  }

  return best ?? sampleUniqueFallback(targetHue, placed, usedHex, hueDrift, random)
}

/**
 * Minimum OKLab distance we aim for between generated colors. It eases as
 * palettes grow and for harmonies whose colors necessarily share tonal space
 * (monochromatic, analogous).
 */
export function spacingTarget(totalCount: number, harmony: ConcreteHarmony): number {
  const count = Math.max(1, totalCount)
  const base = count <= 3 ? 0.1 : count <= 5 ? 0.08 : count <= 8 ? 0.065 : count <= 12 ? 0.05 : 0.04
  if (harmony === 'monochromatic') return base * 0.6
  if (harmony === 'analogous') return base * 0.85
  return base
}

/**
 * Ranks a complete palette's visual composition. Rewards bright and dark
 * anchors, lightness range/spread, chroma hierarchy (quiet support plus
 * focused accents), and spacing; penalizes muddy mid-tone clusters and
 * equally loud palettes. Used to pick the best of several seeded variants of
 * the chosen mood plan.
 */
function scorePalette(
  colors: readonly OklchColor[],
  spacing: number,
  mood: ConcreteMood,
): number {
  const count = colors.length
  if (count <= 1) return 0

  const lightnesses = colors.map((color) => color.l)
  const chromas = colors.map((color) => color.c)
  const minL = Math.min(...lightnesses)
  const maxL = Math.max(...lightnesses)
  const meanL = lightnesses.reduce((sum, value) => sum + value, 0) / count
  const stdL = Math.sqrt(
    lightnesses.reduce((sum, value) => sum + (value - meanL) ** 2, 0) / count,
  )
  const meanC = chromas.reduce((sum, value) => sum + value, 0) / count
  const stdC = Math.sqrt(
    chromas.reduce((sum, value) => sum + (value - meanC) ** 2, 0) / count,
  )
  const minC = Math.min(...chromas)
  const maxC = Math.max(...chromas)
  const midCount = lightnesses.filter((value) => value >= 0.45 && value <= 0.75).length

  let minDelta = Infinity
  for (let first = 0; first < count; first += 1) {
    for (let second = first + 1; second < count; second += 1) {
      minDelta = Math.min(minDelta, deltaEOK(colors[first], colors[second]))
    }
  }

  const bright = clamp((maxL - 0.82) / 0.11, 0, 1)
  const dark = clamp((0.36 - minL) / 0.16, 0, 1)
  const lightnessRange = clamp((maxL - minL) / 0.65, 0, 1)
  const lightnessSpread = clamp(stdL / 0.22, 0, 1)
  const quiet = clamp((0.055 - minC) / 0.045, 0, 1)
  const accent = clamp((maxC - 0.09) / 0.08, 0, 1)
  const chromaRange = clamp((maxC - minC) / 0.14, 0, 1)
  const chromaSpread = clamp(stdC / 0.05, 0, 1)
  const loudPenalty = clamp((minC - 0.07) / 0.06, 0, 0.55)
  const midPenalty = clamp(midCount / count - 0.45, 0, 0.55)
  const spacingPenalty =
    Math.max(0, spacing - minDelta) * 80 +
    Math.max(0, spacing * 0.85 - minDelta) * 300

  let score =
    bright * 2.3 +
    dark * 1.2 +
    lightnessRange * 0.9 +
    lightnessSpread * 0.7 +
    quiet * 1.4 +
    accent * 1.2 +
    chromaRange * 0.9 +
    chromaSpread * 0.9 -
    loudPenalty * 1.3 -
    midPenalty * 0.8 -
    spacingPenalty

  if (mood === 'vivid') score += clamp((meanC - 0.08) / 0.05, 0, 1) * 0.35
  if (mood === 'soft') score += clamp((meanL - 0.65) / 0.15, 0, 1) * 0.25
  if (mood === 'moody') score += clamp((0.62 - meanL) / 0.15, 0, 1) * 0.25
  return score
}

function parseSwatches(swatches: readonly PaletteColorInput[]): ParsedEntry[] {
  return swatches.map((swatch) => {
    const oklch = hexToOklch(swatch.hex)
    return {
      hex: swatch.hex,
      locked: swatch.locked,
      oklch,
      chromatic: oklch.c >= ACHROMATIC_CHROMA,
    }
  })
}

function candidateAttempts(totalCount: number): number {
  if (totalCount <= 5) return 24
  if (totalCount <= 9) return 16
  return 12
}

/**
 * Generates the next palette.
 *
 * - Locked swatches stay exactly as they are and act as anchors: their hues
 *   shape Auto harmony selection and hue-family assignment.
 * - A mood plan chooses a curated mix of extreme anchors, support tones,
 *   neutrals, and accents; hue families from the chosen harmony are paired
 *   with those roles and shuffled into unlocked slots.
 * - Several deterministic variants of the plan are realized around the locked
 *   colors and scored for lightness hierarchy, chroma rhythm, contrast, and
 *   spacing; the highest-scoring variant wins.
 * - Every generated color clears a count-aware ΔE_OK spacing target against
 *   locked and previously placed colors (with a best-effort fallback).
 */
export function generatePalette({
  swatches,
  harmony,
  mood,
  anchorIndex = null,
  random = Math.random,
}: GeneratePaletteOptions): PaletteGenerationResult {
  const entries = parseSwatches(swatches)
  const totalCount = entries.length
  const lockedChromatic = entries.filter((entry) => entry.locked && entry.chromatic)
  const anchor = resolveHarmonyAnchor(swatches, anchorIndex)
  const anchorHue = anchor.hue ?? random() * 360

  const concreteHarmony = resolveHarmony(
    harmony,
    lockedChromatic.map((entry) => entry.oklch.h),
    anchorHue,
    totalCount,
    random,
  )
  const concreteMood = resolveMood(mood, random)

  if (totalCount === 0) {
    return { colors: [], harmony: concreteHarmony, mood: concreteMood }
  }

  const unlockedIndices = entries.flatMap((entry, index) => (entry.locked ? [] : [index]))
  if (unlockedIndices.length === 0) {
    return {
      colors: entries.map((entry) => entry.hex),
      harmony: concreteHarmony,
      mood: concreteMood,
    }
  }

  const offsets = harmonyOffsets(concreteHarmony, totalCount)
  const loads = computeFamilyLoads(
    offsets,
    anchorHue,
    lockedChromatic.map((entry) => entry.oklch.h),
  )
  const jitter = hueJitter(concreteHarmony, totalCount)
  const hueDrift = Math.max(2, jitter * 0.6)
  const spacing = spacingTarget(totalCount, concreteHarmony)
  const roleIds = sampleMoodRoles(concreteMood, unlockedIndices.length, random)
  const candidateCount = candidateAttempts(totalCount)

  let bestColors: string[] | null = null
  let bestScore = -Infinity

  for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
    const families = orderFamilies(unlockedIndices.length, offsets, loads, random)
    // Chromatic roles take the least-represented hue families first; quiet
    // neutral/paper roles fill later families so they never waste an empty
    // hue family that a chromatic color should occupy.
    const roles = shuffle(
      roleIds.map((roleId) => TONE_ROLES[roleId]),
      random,
    ).sort(
      (first, second) =>
        Number(first.id === 'neutral' || first.id === 'paper') -
        Number(second.id === 'neutral' || second.id === 'paper'),
    )
    const targets = roles.map((role, index) => ({
      role,
      hue: normalizeHue(
        anchorHue + offsets[families[index]] + range(random, -jitter, jitter),
      ),
    }))
    const slotOrder = shuffle(unlockedIndices, random)
    const colors = entries.map((entry) => entry.hex)
    const placed = entries.filter((entry) => entry.locked).map((entry) => entry.oklch)
    const usedHex = new Set(entries.map((entry) => entry.hex.toUpperCase()))
    let failed = false

    targets.forEach((target, index) => {
      const slot = slotOrder[index]
      const realized = realizeTarget(
        target.role,
        target.hue,
        placed,
        usedHex,
        spacing,
        hueDrift,
        random,
      )
      if (!realized) {
        failed = true
        return
      }
      colors[slot] = realized.hex
      placed.push(realized.color)
      usedHex.add(realized.hex)
    })
    if (failed) continue

    const score = scorePalette(
      colors.map((hex) => hexToOklch(hex)),
      spacing,
      concreteMood,
    )
    if (bestColors === null || score > bestScore) {
      bestColors = colors
      bestScore = score
    }
  }

  return {
    colors: bestColors ?? entries.map((entry) => entry.hex),
    harmony: concreteHarmony,
    mood: concreteMood,
  }
}

/**
 * Generates one color that fits the existing palette and active settings.
 * Existing colors are treated as anchors (locked or not): the least-used hue
 * family is chosen, then candidate roles are sampled and the one that most
 * improves the complete palette's aesthetic score wins.
 */
export function generateAdditionalColor({
  colors,
  harmony,
  mood,
  anchorIndex = null,
  random = Math.random,
}: GenerateAdditionalColorOptions): AdditionalColorResult {
  const existing = colors.map((hex) => {
    const oklch = hexToOklch(hex)
    return { hex, oklch, chromatic: oklch.c >= ACHROMATIC_CHROMA }
  })
  const chromatic = existing.filter((entry) => entry.chromatic)
  const totalCount = existing.length + 1
  const explicitAnchor =
    isValidAnchorIndex(anchorIndex, existing.length) && existing[anchorIndex]?.chromatic
      ? existing[anchorIndex]
      : null
  const anchorHue = explicitAnchor?.oklch.h ?? chromatic[0]?.oklch.h ?? random() * 360

  const concreteHarmony = resolveHarmony(
    harmony,
    chromatic.map((entry) => entry.oklch.h),
    anchorHue,
    totalCount,
    random,
  )
  const concreteMood = resolveMood(mood, random)

  const offsets = harmonyOffsets(concreteHarmony, totalCount)
  const loads = computeFamilyLoads(
    offsets,
    anchorHue,
    chromatic.map((entry) => entry.oklch.h),
  )
  const minimumLoad = Math.min(...loads)
  const leastLoaded = shuffle(
    offsets
      .map((_, index) => index)
      .filter((index) => loads[index] <= minimumLoad + 1e-9),
    random,
  )
  const familyIndex = leastLoaded[0] ?? 0

  const jitter = hueJitter(concreteHarmony, totalCount)
  const drift = Math.max(4, jitter)
  const targetHue = normalizeHue(
    anchorHue + offsets[familyIndex] + range(random, -jitter, jitter),
  )
  const spacing = spacingTarget(totalCount, concreteHarmony)
  const placed = existing.map((entry) => entry.oklch)
  const usedHex = new Set(colors.map((hex) => hex.toUpperCase()))
  const roleIds: ToneRoleId[] = moodAdditionRoles(concreteMood)
  const candidatesPerRole = 12

  let best: { hex: string; score: number } | null = null
  for (const roleId of roleIds) {
    const role = TONE_ROLES[roleId]
    for (let attempt = 0; attempt < candidatesPerRole; attempt += 1) {
      const hue =
        attempt === 0
          ? targetHue
          : normalizeHue(targetHue + range(random, -drift, drift))
      const sampled = sampleRoleCandidate(role, hue, random)
      if (usedHex.has(sampled.hex)) continue

      const score = scorePalette([...placed, sampled.color], spacing, concreteMood)
      if (!best || score > best.score) {
        best = { hex: sampled.hex, score }
      }
    }
  }

  const fallback =
    best?.hex ??
    sampleUniqueFallback(targetHue, placed, usedHex, drift, random)?.hex ??
    oklchToHex({ l: 0.6, c: 0.08, h: targetHue })

  return { hex: fallback, harmony: concreteHarmony, mood: concreteMood }
}
