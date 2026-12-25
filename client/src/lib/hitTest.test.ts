import { describe, expect, it } from 'vitest'
import type { Shape } from '@shared/types'
import { containsBox, distanceToSegment, getBounds, hitsStroke, shapeAtPoint, unionBoxes } from './hitTest'

const base = { color: '#000', strokeWidth: 2, updatedAt: 0, updatedBy: 'u' }

const rect: Shape = { ...base, id: 'rect', type: 'rect', x: 0, y: 0, width: 100, height: 100 }
const ellipse: Shape = { ...base, id: 'ellipse', type: 'ellipse', x: 0, y: 0, width: 100, height: 50 }
const line: Shape = { ...base, id: 'line', type: 'line', x: 0, y: 0, width: 100, height: 0 }
const pen: Shape = { ...base, id: 'pen', type: 'pen', x: 10, y: 10, points: [[0, 0], [20, 0], [20, 20]] }
const text: Shape = { ...base, id: 'text', type: 'text', x: 0, y: 0, width: 80, height: 30, text: 'hi', fontSize: 24 }

describe('distanceToSegment', () => {
  it('measures straight down to the middle of a segment', () => {
    expect(distanceToSegment([50, 10], [0, 0], [100, 0])).toBe(10)
  })

  it('measures to the nearest end when past the segment', () => {
    expect(distanceToSegment([103, 4], [0, 0], [100, 0])).toBe(5)
  })
})

describe('getBounds', () => {
  it('includes half the stroke width around a rect', () => {
    expect(getBounds(rect)).toEqual({ x: -1, y: -1, width: 102, height: 102 })
  })

  it('handles a line drawn right-to-left', () => {
    const backwards: Shape = { ...base, id: 'l', type: 'line', x: 100, y: 0, width: -100, height: 50 }
    expect(getBounds(backwards)).toEqual({ x: -1, y: -1, width: 102, height: 52 })
  })

  it('places pen bounds using its relative points plus the ink radius', () => {
    expect(getBounds(pen)).toEqual({ x: 8, y: 8, width: 24, height: 24 })
  })
})

describe('hitsStroke', () => {
  it('hits a rect on its outline but not in its empty middle', () => {
    expect(hitsStroke(rect, [0, 50], 4)).toBe(true)
    expect(hitsStroke(rect, [50, 50], 4)).toBe(false)
  })

  it('hits an ellipse on its edge', () => {
    expect(hitsStroke(ellipse, [100, 25], 4)).toBe(true)
    expect(hitsStroke(ellipse, [50, 25], 4)).toBe(false)
  })

  it('gives thin lines a forgiving grab area', () => {
    expect(hitsStroke(line, [50, 4], 4)).toBe(true)
    expect(hitsStroke(line, [50, 12], 4)).toBe(false)
  })

  it('hits a pen stroke along its points, offset by its position', () => {
    expect(hitsStroke(pen, [30, 20], 4)).toBe(true) // on the vertical part
    expect(hitsStroke(pen, [12, 28], 4)).toBe(false) // inside the corner, away from the ink
  })

  it('treats text as solid', () => {
    expect(hitsStroke(text, [40, 15], 4)).toBe(true)
  })
})

describe('shapeAtPoint', () => {
  it('returns null on empty space', () => {
    expect(shapeAtPoint([rect], [300, 300], 4)).toBeNull()
  })

  it('picks the topmost shape when strokes overlap', () => {
    const top: Shape = { ...rect, id: 'top' }
    expect(shapeAtPoint([rect, top], [0, 50], 4)?.id).toBe('top')
  })

  it('grabs a hollow rect by clicking inside it', () => {
    expect(shapeAtPoint([rect], [50, 50], 4)?.id).toBe('rect')
  })

  it('prefers a stroke under the pointer over a hollow shape drawn on top of it', () => {
    const doodle: Shape = { ...line, id: 'doodle', x: 20, y: 50, width: 60 }
    // The rect was drawn last (on top), but the click lands on the doodle's ink.
    expect(shapeAtPoint([doodle, rect], [50, 50], 4)?.id).toBe('doodle')
  })
})

describe('containsBox / unionBoxes', () => {
  it('only counts boxes that are fully inside', () => {
    const outer = { x: 0, y: 0, width: 100, height: 100 }
    expect(containsBox(outer, { x: 10, y: 10, width: 20, height: 20 })).toBe(true)
    expect(containsBox(outer, { x: 90, y: 10, width: 20, height: 20 })).toBe(false)
  })

  it('wraps several boxes in one', () => {
    expect(unionBoxes([{ x: 0, y: 0, width: 10, height: 10 }, { x: 50, y: 20, width: 10, height: 30 }])).toEqual({
      x: 0,
      y: 0,
      width: 60,
      height: 50,
    })
    expect(unionBoxes([])).toBeNull()
  })
})
