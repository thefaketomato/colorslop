export interface Rgb {
  r: number
  g: number
  b: number
}

export interface Hsv {
  /** Hue angle in degrees, normalized to [0, 360). */
  h: number
  /** Saturation percentage, 0–100. */
  s: number
  /** Value (brightness) percentage, 0–100. */
  v: number
}

export const INK_DARK = '#0B0B0F'
export const INK_LIGHT = '#FFFFFF'

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * Accepts `#RGB`, `RGB`, `#RRGGBB` or `RRGGBB` and returns an uppercase
 * six-digit hex string, or null when the input is not a valid hex color.
 */
export function normalizeHex(input: string): string | null {
  const match = HEX_PATTERN.exec(input.trim())
  if (!match) return null

  let digits = match[1].toUpperCase()
  if (digits.length === 3) {
    digits = digits
      .split('')
      .map((digit) => digit + digit)
      .join('')
  }
  return `#${digits}`
}

export function hexToRgb(hex: string): Rgb {
  const normalized = normalizeHex(hex)
  if (!normalized) {
    throw new Error(`Invalid hex color: ${hex}`)
  }
  const value = Number.parseInt(normalized.slice(1), 16)
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  }
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (channel: number) =>
    Math.round(Math.min(255, Math.max(0, channel)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase()
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

/** Converts HSL (hue in degrees, saturation/lightness as percentages) to hex. */
export function hslToHex(hue: number, saturation: number, lightness: number): string {
  const h = ((hue % 360) + 360) % 360
  const s = Math.min(100, Math.max(0, saturation)) / 100
  const l = Math.min(100, Math.max(0, lightness)) / 100

  const chroma = (1 - Math.abs(2 * l - 1)) * s
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - chroma / 2

  let r = 0
  let g = 0
  let b = 0
  if (h < 60) {
    r = chroma
    g = x
  } else if (h < 120) {
    r = x
    g = chroma
  } else if (h < 180) {
    g = chroma
    b = x
  } else if (h < 240) {
    g = x
    b = chroma
  } else if (h < 300) {
    r = x
    b = chroma
  } else {
    r = chroma
    b = x
  }

  return rgbToHex({
    r: (r + m) * 255,
    g: (g + m) * 255,
    b: (b + m) * 255,
  })
}

/** Converts sRGB channels into HSV (hue 0–360°, saturation/value 0–100%). */
export function rgbToHsv(rgb: Rgb): Hsv {
  const r = Math.min(255, Math.max(0, rgb.r)) / 255
  const g = Math.min(255, Math.max(0, rgb.g)) / 255
  const b = Math.min(255, Math.max(0, rgb.b)) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min

  let hue = 0
  if (delta > 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6)
    else if (max === g) hue = 60 * ((b - r) / delta + 2)
    else hue = 60 * ((r - g) / delta + 4)
  }
  const normalizedHue = ((hue % 360) + 360) % 360
  const saturation = max === 0 ? 0 : delta / max

  return {
    h: normalizedHue,
    s: saturation * 100,
    v: max * 100,
  }
}

/** Converts HSV (hue degrees, saturation/value percentages) to hex. */
export function hsvToHex(hue: number, saturation: number, value: number): string {
  const h = ((hue % 360) + 360) % 360
  const s = Math.min(100, Math.max(0, saturation)) / 100
  const v = Math.min(100, Math.max(0, value)) / 100
  const chroma = v * s
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - chroma

  let r = 0
  let g = 0
  let b = 0
  if (h < 60) {
    r = chroma
    g = x
  } else if (h < 120) {
    r = x
    g = chroma
  } else if (h < 180) {
    g = chroma
    b = x
  } else if (h < 240) {
    g = x
    b = chroma
  } else if (h < 300) {
    r = x
    b = chroma
  } else {
    r = chroma
    b = x
  }

  return rgbToHex({
    r: (r + m) * 255,
    g: (g + m) * 255,
    b: (b + m) * 255,
  })
}

/** WCAG relative luminance for a hex color. */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex)
  const linearize = (channel: number) => {
    const c = channel / 255
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

/** WCAG contrast ratio between two hex colors (1 to 21). */
export function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(first)
  const b = relativeLuminance(second)
  const lighter = Math.max(a, b)
  const darker = Math.min(a, b)
  return (lighter + 0.05) / (darker + 0.05)
}

/** Picks whichever of the two ink colors is more legible on the background. */
export function readableInk(backgroundHex: string): typeof INK_DARK | typeof INK_LIGHT {
  return contrastRatio(backgroundHex, INK_LIGHT) >= contrastRatio(backgroundHex, INK_DARK)
    ? INK_LIGHT
    : INK_DARK
}
