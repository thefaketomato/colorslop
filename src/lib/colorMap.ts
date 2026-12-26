import { type Hsv } from './color'

export interface RectLike {
  left: number
  top: number
  width: number
  height: number
}

export interface WheelPointerVector {
  /** Horizontal offset from the wheel center, normalized so the rim is ±1. */
  x: number
  /** Vertical offset from the wheel center (positive down), rim is ±1. */
  y: number
}

/** Fraction of the value-scale plot reserved above and below the track. */
export const VALUE_TRACK_INSET = 0.05
export const VALUE_TRACK_SPAN = 1 - VALUE_TRACK_INSET * 2

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function normalizeDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360
}

function polarAngleRadians(vector: WheelPointerVector): number {
  // 0 radians at the top (hue 0°), increasing clockwise.
  return Math.atan2(vector.x, -vector.y)
}

function signedAngleDeltaDegrees(fromRadians: number, toRadians: number): number {
  let delta = ((toRadians - fromRadians) * 180) / Math.PI
  delta = ((delta + 540) % 360) - 180
  return delta
}

/** Rounds and clamps HSV to the integer values used by the editor controls. */
export function roundHsv(hsv: Hsv): Hsv {
  return {
    h: normalizeDegrees(Math.round(Number.isFinite(hsv.h) ? hsv.h : 0)) % 360,
    s: Math.round(clamp(Number.isFinite(hsv.s) ? hsv.s : 0, 0, 100)),
    v: Math.round(clamp(Number.isFinite(hsv.v) ? hsv.v : 0, 0, 100)),
  }
}

/** Pointer position as a vector from the wheel center, rim = radius 1. */
export function wheelPointerVector(
  clientX: number,
  clientY: number,
  rect: RectLike,
): WheelPointerVector {
  const radius = Math.min(rect.width, rect.height) / 2
  if (!(radius > 0)) return { x: 0, y: 0 }
  return {
    x: (clientX - (rect.left + rect.width / 2)) / radius,
    y: (clientY - (rect.top + rect.height / 2)) / radius,
  }
}

/**
 * Converts a wheel pointer into an absolute HSV color (hue and saturation from
 * the pointer, value preserved).
 */
export function hsvFromWheelPointer(
  clientX: number,
  clientY: number,
  rect: RectLike,
  value: number,
  fallbackHue = 0,
): Hsv {
  const vector = wheelPointerVector(clientX, clientY, rect)
  const radius = Math.hypot(vector.x, vector.y)
  const saturation = radius * 100
  const hue = radius < 0.02 ? fallbackHue : (polarAngleRadians(vector) * 180) / Math.PI
  return roundHsv({ h: normalizeDegrees(hue), s: saturation, v: value })
}

/**
 * Applies a relative wheel drag to a starting HSV color, keeping the grab
 * offset so collision-nudged dots do not jump on pickup.
 */
export function dragWheelHsv(
  start: Hsv,
  startVector: WheelPointerVector,
  currentVector: WheelPointerVector,
): Hsv {
  const startRadius = Math.hypot(startVector.x, startVector.y)
  const currentRadius = Math.hypot(currentVector.x, currentVector.y)
  const saturation = start.s + (currentRadius - startRadius) * 100

  let hue = start.h
  if (currentRadius >= 0.02) {
    if (startRadius >= 0.02) {
      hue =
        start.h +
        signedAngleDeltaDegrees(polarAngleRadians(startVector), polarAngleRadians(currentVector))
    } else {
      hue = (polarAngleRadians(currentVector) * 180) / Math.PI
    }
  }

  return roundHsv({ h: normalizeDegrees(hue), s: saturation, v: start.v })
}

/** Converts a pointer Y coordinate on the value scale into 0–100 value. */
export function valueFromPointer(clientY: number, rect: RectLike): number {
  if (!(rect.height > 0)) return 0
  const top = rect.top + rect.height * VALUE_TRACK_INSET
  const span = rect.height * VALUE_TRACK_SPAN
  return clamp((1 - (clientY - top) / span) * 100, 0, 100)
}

/** Converts a value-scale pointer into an absolute HSV color (hue/s retained). */
export function hsvFromValuePointer(
  clientY: number,
  rect: RectLike,
  hue: number,
  saturation: number,
): Hsv {
  return roundHsv({ h: hue, s: saturation, v: valueFromPointer(clientY, rect) })
}

/** Applies a relative vertical value-scale drag to a starting HSV color. */
export function dragValueHsv(
  start: Hsv,
  startClientY: number,
  clientY: number,
  rect: RectLike,
): Hsv {
  const span = Math.max(1, rect.height * VALUE_TRACK_SPAN)
  const value = start.v + ((startClientY - clientY) / span) * 100
  return roundHsv({ h: start.h, s: start.s, v: value })
}
