import { describe, expect, it } from 'vitest'
import type { Shape } from '@shared/types'
import { boardReducer, initialBoardState, type BoardState } from './boardReducer'

/** A small rect with sensible defaults; override only what a test cares about. */
function rect(overrides: Partial<Shape> = {}): Shape {
  return {
    id: 'a',
    type: 'rect',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    color: '#000',
    strokeWidth: 2,
    updatedAt: 100,
    updatedBy: 'u1',
    ...overrides,
  } as Shape
}

const withShapes = (...shapes: Shape[]): BoardState => ({ shapes })

describe('boardReducer', () => {
  describe('shape:add', () => {
    it('adds a shape to the board', () => {
      const next = boardReducer(initialBoardState, { type: 'shape:add', shape: rect() })
      expect(next.shapes).toHaveLength(1)
      expect(next.shapes[0].id).toBe('a')
    })

    it('ignores a shape that is already on the board', () => {
      const state = withShapes(rect())
      const next = boardReducer(state, { type: 'shape:add', shape: rect() })
      expect(next).toBe(state)
    })

    it('inserts at a given position in the stack', () => {
      const state = withShapes(rect({ id: 'a' }), rect({ id: 'c' }))
      const next = boardReducer(state, { type: 'shape:add', shape: rect({ id: 'b' }), index: 1 })
      expect(next.shapes.map((s) => s.id)).toEqual(['a', 'b', 'c'])
    })

    it('never mutates the previous state', () => {
      const state = withShapes(rect())
      const next = boardReducer(state, { type: 'shape:add', shape: rect({ id: 'b' }) })
      expect(state.shapes).toHaveLength(1)
      expect(next.shapes).not.toBe(state.shapes)
    })
  })

  describe('shape:update', () => {
    it('merges changes into the matching shape', () => {
      const state = withShapes(rect(), rect({ id: 'b' }))
      const next = boardReducer(state, { type: 'shape:update', id: 'a', changes: { x: 50 }, updatedAt: 200, updatedBy: 'me' })
      expect(next.shapes[0]).toMatchObject({ id: 'a', x: 50, updatedAt: 200, updatedBy: 'me' })
      expect(next.shapes[1]).toBe(state.shapes[1]) // untouched shapes keep their identity
    })

    it('drops an update older than the current shape (last-write-wins)', () => {
      const state = withShapes(rect({ updatedAt: 300, updatedBy: 'me' }))
      const next = boardReducer(state, { type: 'shape:update', id: 'a', changes: { x: 50 }, updatedAt: 200, updatedBy: 'me' })
      expect(next).toBe(state)
    })

    it('breaks an exact timestamp tie by user id, so every client settles on the same winner', () => {
      // Two users update the same shape at the same millisecond. Whichever
      // order the updates arrive in, the higher user id ('bob') wins.
      const start = withShapes(rect({ updatedAt: 100, updatedBy: 'x' }))
      const fromAnn = { type: 'shape:update', id: 'a', changes: { x: 1 }, updatedAt: 500, updatedBy: 'ann' } as const
      const fromBob = { type: 'shape:update', id: 'a', changes: { x: 2 }, updatedAt: 500, updatedBy: 'bob' } as const

      const annFirst = boardReducer(boardReducer(start, fromAnn), fromBob)
      const bobFirst = boardReducer(boardReducer(start, fromBob), fromAnn)
      expect(annFirst.shapes[0].x).toBe(2)
      expect(bobFirst.shapes[0].x).toBe(2)
    })

    it('ignores an update for a shape that does not exist', () => {
      const state = withShapes(rect())
      const next = boardReducer(state, { type: 'shape:update', id: 'missing', changes: { x: 50 }, updatedAt: 200, updatedBy: 'me' })
      expect(next).toBe(state)
    })
  })

  it('shape:delete removes only the matching shape', () => {
    const next = boardReducer(withShapes(rect(), rect({ id: 'b' })), { type: 'shape:delete', id: 'a' })
    expect(next.shapes.map((s) => s.id)).toEqual(['b'])
  })

  it('board:clear empties the board', () => {
    const next = boardReducer(withShapes(rect(), rect({ id: 'b' })), { type: 'board:clear' })
    expect(next.shapes).toEqual([])
  })

  it('board:state replaces the whole board', () => {
    const next = boardReducer(withShapes(rect()), { type: 'board:state', shapes: [rect({ id: 'z' })] })
    expect(next.shapes.map((s) => s.id)).toEqual(['z'])
  })
})
