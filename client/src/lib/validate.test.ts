import { describe, expect, it } from 'vitest'
import { isShape, parseShapes } from '@shared/validate'

const base = { id: 'a', x: 0, y: 0, color: '#000', strokeWidth: 2, updatedAt: 1, updatedBy: 'u' }

describe('isShape', () => {
  it('accepts every valid shape type', () => {
    expect(isShape({ ...base, type: 'pen', points: [[0, 0], [1, 1, 0.5]] })).toBe(true)
    expect(isShape({ ...base, type: 'rect', width: 10, height: 5 })).toBe(true)
    expect(isShape({ ...base, type: 'ellipse', width: 10, height: 5 })).toBe(true)
    expect(isShape({ ...base, type: 'line', width: -10, height: 5 })).toBe(true)
    expect(isShape({ ...base, type: 'text', text: 'hi', fontSize: 20, width: 30, height: 25 })).toBe(true)
  })

  it('rejects non-objects and unknown types', () => {
    expect(isShape(null)).toBe(false)
    expect(isShape('rect')).toBe(false)
    expect(isShape({ ...base, type: 'star', width: 10, height: 10 })).toBe(false)
  })

  it('rejects missing or broken fields', () => {
    expect(isShape({ ...base, type: 'rect', width: 10 })).toBe(false) // no height
    expect(isShape({ ...base, x: NaN, type: 'rect', width: 10, height: 10 })).toBe(false)
    expect(isShape({ ...base, id: '', type: 'rect', width: 10, height: 10 })).toBe(false)
    expect(isShape({ ...base, type: 'rect', width: -10, height: 10 })).toBe(false) // boxes are never negative
  })

  it('rejects pen strokes with no points or malformed points', () => {
    expect(isShape({ ...base, type: 'pen', points: [] })).toBe(false)
    expect(isShape({ ...base, type: 'pen', points: [[0]] })).toBe(false)
    expect(isShape({ ...base, type: 'pen', points: [[0, 'x']] })).toBe(false)
  })
})

describe('parseShapes', () => {
  it('keeps the valid shapes and drops the rest', () => {
    const data = [{ ...base, type: 'rect', width: 10, height: 10 }, { broken: true }, 42]
    expect(parseShapes(data)).toHaveLength(1)
  })

  it('gives an empty board for anything that is not an array', () => {
    expect(parseShapes({ shapes: [] })).toEqual([])
    expect(parseShapes(null)).toEqual([])
  })
})
