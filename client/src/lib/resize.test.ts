import { describe, expect, it } from 'vitest'
import type { LineShape, Shape } from '@shared/types'
import {
  geometryChanges,
  handleAtPoint,
  handlesFor,
  MIN_RESIZE,
  moveLineEnd,
  resizeShape,
  resizeTransform,
  type ResizeTransform,
} from './resize'

const none = { shift: false, alt: false }
const shift = { shift: true, alt: false }
const alt = { shift: false, alt: true }

const box = { x: 0, y: 0, width: 100, height: 50 }
const base = { color: '#000', strokeWidth: 2, updatedAt: 0, updatedBy: 'u' }
const at = (anchor: [number, number], sx: number, sy: number): ResizeTransform => ({ anchor, sx, sy })

describe('resizeTransform', () => {
  it('a corner scales both axes around the opposite corner', () => {
    expect(resizeTransform(box, 'se', [50, 50], none)).toEqual({ anchor: [0, 0], sx: 1.5, sy: 2 })
    expect(resizeTransform(box, 'nw', [20, 10], none)).toEqual({ anchor: [100, 50], sx: 0.8, sy: 0.8 })
  })

  it('an edge scales one axis only', () => {
    expect(resizeTransform(box, 'e', [50, 30], none)).toMatchObject({ sx: 1.5, sy: 1 })
  })

  it('dragging past the opposite edge gives a negative scale (a flip)', () => {
    expect(resizeTransform(box, 'e', [-150, 0], none).sx).toBe(-0.5)
  })

  it('Shift on a corner keeps proportions, following the bigger drag', () => {
    const t = resizeTransform(box, 'se', [100, 10], shift)
    expect(t.sx).toBe(2)
    expect(t.sy).toBe(2)
  })

  it('Shift on an edge grows the other axis evenly around the centre', () => {
    expect(resizeTransform(box, 's', [0, 50], shift)).toEqual({ anchor: [50, 0], sx: 2, sy: 2 })
  })

  it('Alt resizes around the centre', () => {
    expect(resizeTransform(box, 'se', [10, 10], alt)).toEqual({ anchor: [50, 25], sx: 1.2, sy: 1.4 })
  })

  it('lockAspect acts like Shift (used for text)', () => {
    const t = resizeTransform(box, 'se', [100, 0], none, true)
    expect(t.sx).toBe(t.sy)
  })

  it('never squashes below the minimum size', () => {
    const t = resizeTransform(box, 'se', [-100, 0], none)
    expect(t.sx * box.width).toBeCloseTo(MIN_RESIZE)
  })
})

describe('resizeShape', () => {
  const rect: Shape = { ...base, id: 'r', type: 'rect', x: 0, y: 0, width: 100, height: 50 }

  it('scales a rect and keeps its stroke width', () => {
    expect(resizeShape(rect, at([0, 0], 2, 2))).toMatchObject({ x: 0, y: 0, width: 200, height: 100, strokeWidth: 2 })
  })

  it('a flipped rect keeps a positive size and moves instead', () => {
    expect(resizeShape(rect, at([0, 0], -1, 1))).toMatchObject({ x: -100, y: 0, width: 100, height: 50 })
  })

  it('scales a pen stroke and keeps real pressure', () => {
    const pen: Shape = { ...base, id: 'p', type: 'pen', x: 10, y: 10, points: [[0, 0], [10, 5, 0.5]] }
    expect(resizeShape(pen, at([0, 0], 2, 2))).toMatchObject({ x: 20, y: 20, points: [[0, 0], [20, 10, 0.5]] })
  })

  it('mirrors a pen stroke on a flip', () => {
    const pen: Shape = { ...base, id: 'p', type: 'pen', x: 0, y: 0, points: [[0, 0], [10, 5]] }
    expect(resizeShape(pen, at([0, 0], -1, 1))).toMatchObject({ points: [[0, 0], [-10, 5]] })
  })

  it('scales a line through both of its ends, keeping its direction', () => {
    const line: Shape = { ...base, id: 'l', type: 'line', x: 10, y: 10, width: 40, height: -20 }
    expect(resizeShape(line, at([0, 0], 2, 2))).toMatchObject({ x: 20, y: 20, width: 80, height: -40 })
  })

  it('scales text through its font size', () => {
    const text: Shape = { ...base, id: 't', type: 'text', x: 0, y: 0, text: 'hi', fontSize: 20, width: 100, height: 25 }
    expect(resizeShape(text, at([0, 0], 2, 2))).toMatchObject({ fontSize: 40, width: 200, height: 50 })
  })

  it('never stretches text on an uneven resize: it scales by the average', () => {
    const text: Shape = { ...base, id: 't', type: 'text', x: 0, y: 0, text: 'hi', fontSize: 20, width: 100, height: 25 }
    expect(resizeShape(text, at([0, 0], 4, 1))).toMatchObject({ fontSize: 40 })
  })

  it('rounds to 2 decimals so repeated resizes do not drift', () => {
    expect(resizeShape(rect, at([0, 0], 1 / 3, 1))).toMatchObject({ width: 33.33 })
  })
})

describe('moveLineEnd', () => {
  const line: LineShape = { ...base, id: 'l', type: 'line', x: 0, y: 0, width: 100, height: 0 }

  it('moves the end, leaving the start in place', () => {
    expect(moveLineEnd(line, 'end', [50, 50], false)).toMatchObject({ x: 0, y: 0, width: 50, height: 50 })
  })

  it('moves the start, leaving the end in place', () => {
    expect(moveLineEnd(line, 'start', [20, 10], false)).toMatchObject({ x: 20, y: 10, width: 80, height: -10 })
  })

  it('Shift snaps to 15° steps around the fixed end', () => {
    expect(moveLineEnd(line, 'end', [100, 5], true).height).toBeCloseTo(0)
  })
})

describe('handles', () => {
  const rect: Shape = { ...base, id: 'r', type: 'rect', x: 0, y: 0, width: 100, height: 50 }

  it('gives a shape all eight handles', () => {
    expect(handlesFor([rect], box)).toHaveLength(8)
  })

  it('gives a single text corners only, and a single line none', () => {
    const text: Shape = { ...base, id: 't', type: 'text', x: 0, y: 0, text: 'hi', fontSize: 20, width: 40, height: 25 }
    const line: Shape = { ...base, id: 'l', type: 'line', x: 0, y: 0, width: 40, height: 0 }
    expect(handlesFor([text], box)).toEqual(['nw', 'ne', 'se', 'sw'])
    expect(handlesFor([line], box)).toEqual([])
  })

  it('hides edge handles on a very thin box', () => {
    expect(handlesFor([rect], { x: 0, y: 0, width: 100, height: 10 })).not.toContain('e')
  })

  it('finds the handle under the pointer', () => {
    expect(handleAtPoint(box, ['nw', 'se'], [98, 52], 7)).toBe('se')
    expect(handleAtPoint(box, ['nw', 'se'], [50, 25], 7)).toBeNull()
  })
})

it('geometryChanges carries only geometry, not style', () => {
  const pen: Shape = { ...base, id: 'p', type: 'pen', x: 1, y: 2, points: [[0, 0]] }
  expect(geometryChanges(pen)).toEqual({ x: 1, y: 2, points: [[0, 0]] })
})
