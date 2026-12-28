import { describe, expect, it } from 'vitest'
import { LIMITS } from '@shared/limits'
import { isBoardId, isShape, parseShapes } from '@shared/validate'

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

describe('isShape limits', () => {
  it('rejects shapes beyond the size limits', () => {
    const tooManyPoints = Array.from({ length: LIMITS.maxPenPoints + 1 }, (_, i): [number, number] => [i, 0])
    expect(isShape({ ...base, type: 'pen', points: tooManyPoints })).toBe(false)
    expect(isShape({ ...base, type: 'text', text: 'x'.repeat(LIMITS.maxTextLength + 1), fontSize: 20, width: 1, height: 1 })).toBe(false)
    expect(isShape({ ...base, x: LIMITS.maxCoordinate * 2, type: 'rect', width: 1, height: 1 })).toBe(false)
    expect(isShape({ ...base, id: 'x'.repeat(LIMITS.maxStringLength + 1), type: 'rect', width: 1, height: 1 })).toBe(false)
  })

  it('rejects pressure outside 0 to 1', () => {
    expect(isShape({ ...base, type: 'pen', points: [[0, 0, 2]] })).toBe(false)
  })
})

describe('isBoardId', () => {
  it('accepts URL-safe ids of a sensible length only', () => {
    expect(isBoardId('V1StGXR8_Z5j')).toBe(true)
    expect(isBoardId('short')).toBe(false)
    expect(isBoardId('../etc/passwd')).toBe(false)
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
