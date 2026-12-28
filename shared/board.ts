// The board reducer, shared by client AND server: both apply every change
// with this exact function, so they can never disagree about the result.
// (Relative imports name the real .ts file so Node can run this directly.)
import type { Shape, ShapeChanges } from './types.ts'

export interface BoardState {
  shapes: Shape[]
}

/**
 * Every change to the board is one of these actions. They are named after the
 * socket events on purpose: in Phase 2 an event from another user is
 * dispatched exactly like a local one, so there is only one code path to get right.
 */
export type BoardAction =
  /** `index` puts the shape at that position in the stack (used to undo a delete); default is on top. */
  | { type: 'shape:add'; shape: Shape; index?: number }
  | { type: 'shape:update'; id: string; changes: ShapeChanges; updatedAt: number }
  | { type: 'shape:delete'; id: string }
  | { type: 'board:clear' }
  | { type: 'board:state'; shapes: Shape[] }

export const initialBoardState: BoardState = { shapes: [] }

/**
 * A pure function: (old state, action) gives new state. It never mutates;
 * it always returns new arrays and objects, which is how React knows to re-render.
 */
export function boardReducer(state: BoardState, action: BoardAction): BoardState {
  switch (action.type) {
    case 'shape:add':
      // Ignore a shape we already have. That makes "add" safe to receive twice,
      // which will matter once the network can deliver the same event again.
      if (state.shapes.some((s) => s.id === action.shape.id)) return state
      if (action.index === undefined) return { shapes: [...state.shapes, action.shape] }
      return { shapes: state.shapes.toSpliced(action.index, 0, action.shape) }

    case 'shape:update': {
      const target = state.shapes.find((s) => s.id === action.id)
      // Last-write-wins: an update older than what we have is stale, so drop it.
      if (!target || action.updatedAt < target.updatedAt) return state
      return {
        shapes: state.shapes.map((s) =>
          s.id === action.id ? ({ ...s, ...action.changes, updatedAt: action.updatedAt } as Shape) : s,
        ),
      }
    }

    case 'shape:delete':
      return { shapes: state.shapes.filter((s) => s.id !== action.id) }

    case 'board:clear':
      return { shapes: [] }

    case 'board:state':
      return { shapes: action.shapes }
  }
}
