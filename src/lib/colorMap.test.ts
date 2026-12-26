import { describe, expect, it } from 'vitest'
import {
  dragValueHsv,
  dragWheelHsv,
  hsvFromValuePointer,
  hsvFromWheelPointer,
  roundHsv,
  valueFromPointer,
  wheelPointerVector,
} from './colorMap'

// 200×200 wheel centered at (200, 150) with a 100px radius.
const WHEEL_RECT = { left: 100, top: 50, width: 200, height: 200 }

describe('roundHsv', () => {
  it('rounds and clamps hue/saturation/value into display ranges', () => {
    expect(roundHsv({ h: 360, s: 100.4, v: -3 })).toEqual({ h: 0, s: 100, v: 0 })
    expect(roundHsv({ h: -10, s: 49.6, v: 50.2 })).toEqual({ h: 350, s: 50, v: 50 })
    expect(roundHsv({ h: 0, s: 0, v: 0 })).toEqual({ h: 0, s: 0, v: 0 })
    expect(roundHsv({ h: Number.NaN, s: Number.NaN, v: Number.NaN })).toEqual({
      h: 0,
      s: 0,
      v: 0,
    })
  })
})

describe('color wheel pointer geometry', () => {
  it('maps client positions onto a normalized vector from the wheel center', () => {
    expect(wheelPointerVector(200, 150, WHEEL_RECT)).toEqual({ x: 0, y: 0 })
    expect(wheelPointerVector(200, 50, WHEEL_RECT)).toEqual({ x: 0, y: -1 })
    expect(wheelPointerVector(300, 150, WHEEL_RECT)).toEqual({ x: 1, y: 0 })
    expect(wheelPointerVector(200, 250, WHEEL_RECT)).toEqual({ x: 0, y: 1 })
    expect(wheelPointerVector(100, 150, WHEEL_RECT)).toEqual({ x: -1, y: 0 })
    expect(wheelPointerVector(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({
      x: 0,
      y: 0,
    })
  })

  it('converts absolute wheel pointers to HSV with value preserved', () => {
    expect(hsvFromWheelPointer(200, 50, WHEEL_RECT, 80, 30)).toEqual({
      h: 0,
      s: 100,
      v: 80,
    })
    expect(hsvFromWheelPointer(300, 150, WHEEL_RECT, 80, 30)).toEqual({
      h: 90,
      s: 100,
      v: 80,
    })
    expect(hsvFromWheelPointer(200, 250, WHEEL_RECT, 80, 30)).toEqual({
      h: 180,
      s: 100,
      v: 80,
    })
    expect(hsvFromWheelPointer(100, 150, WHEEL_RECT, 80, 30)).toEqual({
      h: 270,
      s: 100,
      v: 80,
    })
    // Center keeps the fallback hue and clamps beyond the rim to full saturation.
    expect(hsvFromWheelPointer(200, 150, WHEEL_RECT, 65, 30)).toEqual({
      h: 30,
      s: 0,
      v: 65,
    })
    expect(hsvFromWheelPointer(500, 150, WHEEL_RECT, 65, 30)).toEqual({
      h: 90,
      s: 100,
      v: 65,
    })
  })

  it('applies relative wheel drags with angle/radius deltas and clamping', () => {
    const start = { h: 30, s: 50, v: 80 }
    // Drag clockwise by 90° along the rim: hue +90, saturation unchanged.
    expect(dragWheelHsv(start, { x: 0, y: -1 }, { x: 1, y: 0 })).toEqual({
      h: 120,
      s: 50,
      v: 80,
    })
    // Dragging outward increases saturation and clamps at 100%.
    expect(dragWheelHsv(start, { x: 0, y: -1 }, { x: 0, y: -2 })).toEqual({
      h: 30,
      s: 100,
      v: 80,
    })
    // Dragging toward/through the center decreases saturation and clamps at 0%.
    expect(dragWheelHsv(start, { x: 0, y: -1 }, { x: 0, y: -0.25 })).toEqual({
      h: 30,
      s: 0,
      v: 80,
    })
    // Starting at the center picks the pointer angle once the pointer leaves it.
    expect(dragWheelHsv({ h: 30, s: 0, v: 80 }, { x: 0, y: 0 }, { x: 0.5, y: 0 })).toEqual({
      h: 90,
      s: 50,
      v: 80,
    })
    // A tiny current radius keeps the starting hue and nearly zero saturation.
    expect(dragWheelHsv({ h: 30, s: 0, v: 80 }, { x: 0, y: 0 }, { x: 0.01, y: 0 })).toEqual({
      h: 30,
      s: 1,
      v: 80,
    })
  })
})

describe('value scale pointer geometry', () => {
  // Usable track spans y=60..240 inside a 200px-high plot starting at y=50.
  it('maps pointer positions to values using the inset track and clamps', () => {
    expect(valueFromPointer(60, WHEEL_RECT)).toBe(100)
    expect(valueFromPointer(150, WHEEL_RECT)).toBe(50)
    expect(valueFromPointer(240, WHEEL_RECT)).toBe(0)
    expect(valueFromPointer(0, WHEEL_RECT)).toBe(100)
    expect(valueFromPointer(400, WHEEL_RECT)).toBe(0)
    expect(valueFromPointer(150, { left: 0, top: 0, width: 10, height: 0 })).toBe(0)
  })

  it('converts absolute and relative value drags while preserving hue/saturation', () => {
    expect(hsvFromValuePointer(105, WHEEL_RECT, 200, 60)).toEqual({
      h: 200,
      s: 60,
      v: 75,
    })
    const start = { h: 120, s: 80, v: 70 }
    expect(dragValueHsv(start, 150, 105, WHEEL_RECT)).toEqual({ h: 120, s: 80, v: 95 })
    expect(dragValueHsv(start, 150, 400, WHEEL_RECT)).toEqual({ h: 120, s: 80, v: 0 })
    expect(dragValueHsv(start, 150, -200, WHEEL_RECT)).toEqual({ h: 120, s: 80, v: 100 })
  })
})
