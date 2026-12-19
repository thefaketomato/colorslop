import {
  AUTO_HARMONY_WEIGHTS,
  AUTO_MOOD_WEIGHTS,
  CONCRETE_HARMONIES,
  TONE_ROLES,
  harmonyOffsets,
  hueJitter,
  moodAdditionRoles,
  toneDeck,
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

export interface GeneratePaletteOptions {
  swatches: readonly PaletteColorInput[]
  harmony: HarmonyMode
  mood: MoodMode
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

interface ColorTarget {
  hue: number
  role: ToneRole
}

interface Candidate {
  hex: string
  color: OklchColor
  distance: number
}

/** Below this chroma a color is treated as achromatic and does not anchor hue. */
export const ACHROMATIC_CHROMA = 0.02
const MAX_SPACING_ATTEMPTS = 48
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
 * Distributes tone roles across hue families so duplicate roles are spread
 * between families rather than piling up under the same hue (which makes
 * perceptual spacing much harder for two-family schemes like complementary).
 * Returns one role per target, aligned with `familySequence`.
 */
function allocateRoles(
  familySequence: readonly number[],
  mood: ConcreteMood,
  random: RandomSource,
): ToneRoleId[] {
  const pool = shuffle(toneDeck(mood, familySequence.length), random)
  const buckets = new Map<number, number[]>()
  familySequence.forEach((family, targetIndex) => {
    const bucket = buckets.get(family)
    if (bucket) bucket.push(targetIndex)
    else buckets.set(family, [targetIndex])
  })

  const roles: ToneRoleId[] = new Array<ToneRoleId>(familySequence.length)
  const usedByFamily = new Map<number, Set<ToneRoleId>>()
  const filledByFamily = new Map<number, number>()
  const familyIds = [...buckets.keys()]
  let remaining = familySequence.length

  while (remaining > 0) {
    for (const family of shuffle(familyIds, random)) {
      const bucket = buckets.get(family)
      const filled = filledByFamily.get(family) ?? 0
      if (!bucket || filled >= bucket.length) continue

      const used = usedByFamily.get(family) ?? new Set<ToneRoleId>()
      let poolIndex = pool.findIndex((role) => !used.has(role))
      if (poolIndex < 0) poolIndex = 0
      const [role] = pool.splice(poolIndex, 1)

      roles[bucket[filled]] = role
      used.add(role)
      usedByFamily.set(family, used)
      filledByFamily.set(family, filled + 1)
      remaining -= 1
    }
  }

  return roles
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

function sampleRoleCandidate(role: ToneRole, hue: number, random: RandomSource): { hex: string; color: OklchColor } {
  const lightness = clamp(range(random, role.lightness[0], role.lightness[1]), 0.2, 0.95)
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
  random: RandomSource,
): Candidate | null {
  for (let attempt = 0; attempt < 96; attempt += 1) {
    const lightness = range(random, 0.2, 0.95)
    const fraction = range(random, 0.05, 0.9)
    const colorHue = normalizeHue(hue + range(random, -25, 25))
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
 * small jitter until it clears the perceptual spacing target. If the target
 * is unreachable, the most distinct candidate seen is used instead.
 */
function realizeTarget(
  target: ColorTarget,
  placed: readonly OklchColor[],
  usedHex: ReadonlySet<string>,
  spacing: number,
  hueDrift: number,
  random: RandomSource,
): Candidate | null {
  let best: Candidate | null = null

  for (let attempt = 0; attempt < MAX_SPACING_ATTEMPTS; attempt += 1) {
    const hue =
      attempt === 0 ? target.hue : normalizeHue(target.hue + range(random, -hueDrift, hueDrift))
    const sampled = sampleRoleCandidate(target.role, hue, random)
    if (usedHex.has(sampled.hex)) continue

    const distance = minDistanceTo(sampled.color, placed)
    if (!best || distance > best.distance) {
      best = { ...sampled, distance }
    }
    if (distance >= spacing) return best
  }

  return best ?? sampleUniqueFallback(target.hue, placed, usedHex, random)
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

/**
 * Generates the next palette.
 *
 * - Locked swatches stay exactly as they are and act as anchors: their hues
 *   shape Auto harmony selection and hue-family assignment.
 * - Unlocked slots receive hue families from the chosen harmony paired with
 *   tone roles from the chosen mood, shuffled to avoid mechanical ordering.
 * - Every generated color clears a count-aware ΔE_OK spacing target against
 *   locked and previously placed colors (with a best-effort fallback).
 */
export function generatePalette({
  swatches,
  harmony,
  mood,
  random = Math.random,
}: GeneratePaletteOptions): PaletteGenerationResult {
  const entries = parseSwatches(swatches)
  const totalCount = entries.length
  const lockedChromatic = entries.filter((entry) => entry.locked && entry.chromatic)
  const anchorHue = lockedChromatic[0]?.oklch.h ?? random() * 360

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
  const families = orderFamilies(unlockedIndices.length, offsets, loads, random)
  const roles = allocateRoles(families, concreteMood, random).map(
    (roleId) => TONE_ROLES[roleId],
  )
  const jitter = hueJitter(concreteHarmony, totalCount)
  const hueDrift = Math.max(2, jitter * 0.6)

  const targets: ColorTarget[] = families.map((familyIndex, index) => ({
    hue: normalizeHue(anchorHue + offsets[familyIndex] + range(random, -jitter, jitter)),
    role: roles[index],
  }))

  // Decide which unlocked swatch receives which target.
  const slotOrder = shuffle(unlockedIndices, random)
  const colors = entries.map((entry) => entry.hex)
  const placed = entries.filter((entry) => entry.locked).map((entry) => entry.oklch)
  const usedHex = new Set(entries.map((entry) => entry.hex.toUpperCase()))
  const spacing = spacingTarget(totalCount, concreteHarmony)

  targets.forEach((target, index) => {
    const slot = slotOrder[index]
    const realized = realizeTarget(target, placed, usedHex, spacing, hueDrift, random)
    if (!realized) return
    colors[slot] = realized.hex
    placed.push(realized.color)
    usedHex.add(realized.hex)
  })

  return { colors, harmony: concreteHarmony, mood: concreteMood }
}

/**
 * Generates one color that fits the existing palette and active settings.
 * Existing colors are treated as anchors (locked or not): the least-used hue
 * family is chosen, then the candidate tone role that is most perceptually
 * distant from the palette wins.
 */
export function generateAdditionalColor({
  colors,
  harmony,
  mood,
  random = Math.random,
}: GenerateAdditionalColorOptions): AdditionalColorResult {
  const existing = colors.map((hex) => {
    const oklch = hexToOklch(hex)
    return { hex, oklch, chromatic: oklch.c >= ACHROMATIC_CHROMA }
  })
  const chromatic = existing.filter((entry) => entry.chromatic)
  const totalCount = existing.length + 1
  const anchorHue = chromatic[0]?.oklch.h ?? random() * 360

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
    offsets.map((_, index) => index).filter((index) => loads[index] <= minimumLoad + 1e-9),
    random,
  )
  const familyIndex = leastLoaded[0] ?? 0

  const jitter = hueJitter(concreteHarmony, totalCount)
  const drift = Math.max(4, jitter)
  const targetHue = normalizeHue(anchorHue + offsets[familyIndex] + range(random, -jitter, jitter))
  const roles = shuffle(moodAdditionRoles(concreteMood), random)
  const placed = existing.map((entry) => entry.oklch)
  const usedHex = new Set(colors.map((hex) => hex.toUpperCase()))

  let best: Candidate | null = null
  for (const roleId of roles) {
    const role = TONE_ROLES[roleId]
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const hue = attempt === 0 ? targetHue : normalizeHue(targetHue + range(random, -drift, drift))
      const sampled = sampleRoleCandidate(role, hue, random)
      if (usedHex.has(sampled.hex)) continue

      const distance = minDistanceTo(sampled.color, placed)
      if (!best || distance > best.distance) {
        best = { ...sampled, distance }
      }
      // Keep evaluating other roles so the added color is the most distinct
      // option, not merely the first one that clears the spacing target.
    }
  }

  const fallback = best ?? sampleUniqueFallback(targetHue, placed, usedHex, random)
  return {
    hex: fallback?.hex ?? oklchToHex({ l: 0.6, c: 0.08, h: targetHue }),
    harmony: concreteHarmony,
    mood: concreteMood,
  }
}
