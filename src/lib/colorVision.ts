import { hexToRgb, normalizeHex, rgbToHex } from './color'

export const COLOR_VISION_MODES = [
  'off',
  'protanopia',
  'deuteranopia',
  'tritanopia',
  'achromatopsia',
] as const

/** Shown in the mode picker and simulation panel. */
export const COLOR_VISION_APPROXIMATION_NOTE =
  'Approximation only — not a medical diagnostic.'

export type ColorVisionMode = (typeof COLOR_VISION_MODES)[number]
export type DichromacyMode = Exclude<ColorVisionMode, 'off' | 'achromatopsia'>

export interface ColorVisionOption {
  id: ColorVisionMode
  label: string
  shortLabel: string
  description: string
}

export const COLOR_VISION_OPTIONS: readonly ColorVisionOption[] = [
  {
    id: 'off',
    label: 'Off',
    shortLabel: 'Off',
    description: 'Original palette colors.',
  },
  {
    id: 'protanopia',
    label: 'Protanopia',
    shortLabel: 'Protan',
    description: 'Reduced red sensitivity; reds and greens shift closer.',
  },
  {
    id: 'deuteranopia',
    label: 'Deuteranopia',
    shortLabel: 'Deutan',
    description: 'Reduced green sensitivity; reds and greens converge.',
  },
  {
    id: 'tritanopia',
    label: 'Tritanopia',
    shortLabel: 'Tritan',
    description: 'Reduced blue sensitivity; blues and greens shift together.',
  },
  {
    id: 'achromatopsia',
    label: 'Achromatopsia',
    shortLabel: 'Achrom.',
    description: 'No color perception; luminance-only grayscale.',
  },
]

export function colorVisionLabel(mode: ColorVisionMode): string {
  return (
    COLOR_VISION_OPTIONS.find((option) => option.id === mode)?.label ?? 'Off'
  )
}

export function isColorVisionMode(value: unknown): value is ColorVisionMode {
  return (
    typeof value === 'string' &&
    (COLOR_VISION_MODES as readonly string[]).includes(value)
  )
}

export type CvdMatrix = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
]

/**
 * Machado, Oliveira & Fernandes (2009) dichromacy simulation matrices at
 * severity 1.0, applied to linear sRGB.
 */
export const MACHADO_MATRICES: Record<DichromacyMode, CvdMatrix> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
}

/** Relative-luminance coefficients (Rec. 709 / sRGB) for achromatopsia. */
export const ACHROMATOPSIA_LUMINANCE = [0.2126, 0.7152, 0.0722] as const

function srgbChannelToLinear(channel: number): number {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function linearChannelToSrgb(channel: number): number {
  const c = Math.min(1, Math.max(0, channel))
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
}

/**
 * Simulates how a hex color appears with the given color vision mode.
 * Returns a normalized uppercase six-digit hex color, always in sRGB gamut.
 */
export function simulateColorVision(hex: string, mode: ColorVisionMode): string {
  const normalized = normalizeHex(hex)
  if (!normalized) throw new Error(`Invalid hex color: ${hex}`)
  if (mode === 'off') return normalized

  const { r, g, b } = hexToRgb(normalized)
  const linear = [
    srgbChannelToLinear(r),
    srgbChannelToLinear(g),
    srgbChannelToLinear(b),
  ] as const

  if (mode === 'achromatopsia') {
    const gray =
      ACHROMATOPSIA_LUMINANCE[0] * linear[0] +
      ACHROMATOPSIA_LUMINANCE[1] * linear[1] +
      ACHROMATOPSIA_LUMINANCE[2] * linear[2]
    const channel = linearChannelToSrgb(gray) * 255
    return rgbToHex({ r: channel, g: channel, b: channel })
  }

  const matrix = MACHADO_MATRICES[mode]
  const mapped = matrix.map(
    (row) => row[0] * linear[0] + row[1] * linear[1] + row[2] * linear[2],
  )
  return rgbToHex({
    r: linearChannelToSrgb(mapped[0]) * 255,
    g: linearChannelToSrgb(mapped[1]) * 255,
    b: linearChannelToSrgb(mapped[2]) * 255,
  })
}

/** Simulates every color in order without mutating the input. */
export function simulatePalette(
  colors: readonly string[],
  mode: ColorVisionMode,
): string[] {
  return colors.map((hex) => simulateColorVision(hex, mode))
}

/**
 * Simulates unlocked swatches in order while leaving locked swatches at their
 * original colors. Used by the color-vision Apply action and its preview check.
 */
export function simulateSwatches(
  swatches: readonly { hex: string; locked: boolean }[],
  mode: ColorVisionMode,
): string[] {
  return swatches.map((swatch) =>
    swatch.locked ? swatch.hex : simulateColorVision(swatch.hex, mode),
  )
}
