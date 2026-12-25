import { describe, expect, it } from 'vitest'
import { dragBox, dragLine, isFarEnough, isTooSmall, outlineToSvgPath, toCanvasPoint } from './geometry'

const none = { shift: false, alt: false }
const shift = { shift: true, alt: false }
const alt = { shift: false, alt: true }

describe('dragBox', () => {
  it('makes a box from a down-right drag', () => {
    expect(dragBox([10, 10], [60, 40], none)).toEqual({ x: 10, y: 10, width: 50, height: 30 })
  })

  it('normalises an up-left drag to positive width and height', () => {
    expect(dragBox([60, 40], [10, 10], none)).toEqual({ x: 10, y: 10, width: 50, height: 30 })
  })

  it('Shift keeps it square, using the longer side, in the drag direction', () => {
    expect(dragBox([100, 100], [60, 90], shift)).toEqual({ x: 60, y: 60, width: 40, height: 40 })
  })

  it('Alt draws outward from the start point as the centre', () => {
    expect(dragBox([100, 100], [130, 120], alt)).toEqual({ x: 70, y: 80, width: 60, height: 40 })
  })

  it('Shift + Alt gives a square centred on the start point', () => {
    expect(dragBox([100, 100], [110, 130], { shift: true, alt: true })).toEqual({ x: 70, y: 70, width: 60, height: 60 })
  })
})

describe('dragLine', () => {
  it('keeps the direction, so width and height can be negative', () => {
    expect(dragLine([50, 50], [20, 80], none)).toEqual({ x: 50, y: 50, width: -30, height: 30 })
  })

  it('Shift snaps a nearly flat line to horizontal', () => {
    const line = dragLine([0, 0], [100, 4], shift)
    expect(line.height).toBeCloseTo(0)
    expect(line.width).toBeCloseTo(Math.hypot(100, 4))
  })

  it('Shift snaps to 45°', () => {
    const line = dragLine([0, 0], [100, 95], shift)
    expect(line.width).toBeCloseTo(line.height)
  })

  it('Alt mirrors the line through the start point', () => {
    expect(dragLine([50, 50], [70, 60], alt)).toEqual({ x: 30, y: 40, width: 40, height: 20 })
  })
})

describe('isTooSmall', () => {
  it('treats a click without a drag as too small', () => {
    expect(isTooSmall({ x: 0, y: 0, width: 1, height: 1 })).toBe(true)
  })

  it('keeps a long, thin shape', () => {
    expect(isTooSmall({ x: 0, y: 0, width: 50, height: 0 })).toBe(false)
  })
})

describe('toCanvasPoint', () => {
  it('subtracts the canvas offset from the screen position', () => {
    const rect = { left: 100, top: 40 } as DOMRect
    expect(toCanvasPoint(150, 90, rect)).toEqual([50, 50])
  })
})

describe('isFarEnough', () => {
  it('rejects points closer than the minimum distance', () => {
    expect(isFarEnough([0, 0], [0.5, 0.5])).toBe(false)
  })

  it('accepts points at or beyond the minimum distance', () => {
    expect(isFarEnough([0, 0], [3, 4], 5)).toBe(true)
  })
})

describe('outlineToSvgPath', () => {
  it('returns an empty path for too few points', () => {
    expect(outlineToSvgPath([[0, 0], [1, 1]])).toBe('')
  })

  it('returns a closed path that starts at the first point', () => {
    const d = outlineToSvgPath([[0, 0], [10, 0], [10, 10], [0, 10]])
    expect(d.startsWith('M0.00,0.00')).toBe(true)
    expect(d.endsWith('Z')).toBe(true)
  })
})
