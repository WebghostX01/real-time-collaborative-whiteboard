import { describe, expect, it } from 'vitest'
import type { Shape } from '@shared/types'
import type { BoardAction } from './boardReducer'
import { HISTORY_LIMIT, historyReducer, initialHistory, MERGE_WINDOW_MS, type HistoryAction, type HistoryState } from './history'

function rect(id: string, overrides: Partial<Shape> = {}): Shape {
  return { id, type: 'rect', x: 0, y: 0, width: 10, height: 10, color: '#000', strokeWidth: 2, updatedAt: 1, updatedBy: 'u', ...overrides } as Shape
}

/** Runs a sequence of history actions from a starting state. */
const run = (state: HistoryState, ...actions: HistoryAction[]) => actions.reduce(historyReducer, state)
const apply = (actions: BoardAction[], time = 10, mergeKey?: string): HistoryAction => ({ type: 'apply', actions, time, mergeKey })
const undo = (time = 100): HistoryAction => ({ type: 'undo', time, userId: 'me' })
const redo = (time = 200): HistoryAction => ({ type: 'redo', time, userId: 'me' })
const ids = (s: HistoryState) => s.board.shapes.map((shape) => shape.id)

describe('history: add and delete', () => {
  it('undoes and redoes an add', () => {
    const added = run(initialHistory(), apply([{ type: 'shape:add', shape: rect('a') }]))
    expect(ids(added)).toEqual(['a'])
    expect(ids(run(added, undo()))).toEqual([])
    expect(ids(run(added, undo(), redo()))).toEqual(['a'])
  })

  it('restores a deleted shape at its original depth in the stack', () => {
    const start = initialHistory([rect('a'), rect('b'), rect('c')])
    const s = run(start, apply([{ type: 'shape:delete', id: 'b' }]), undo())
    expect(ids(s)).toEqual(['a', 'b', 'c'])
  })

  it('records nothing when a change has no effect', () => {
    const s = run(initialHistory([rect('a')]), apply([{ type: 'shape:add', shape: rect('a') }]))
    expect(s.past).toHaveLength(0)
  })
})

describe('history: updates', () => {
  it('undo restores only the changed fields', () => {
    const start = initialHistory([rect('a', { x: 5, color: '#f00' })])
    const moved = run(start, apply([{ type: 'shape:update', id: 'a', changes: { x: 50 }, updatedAt: 10, updatedBy: 'me' }]))
    const back = run(moved, undo())
    expect(back.board.shapes[0]).toMatchObject({ x: 5, color: '#f00' })
  })

  it('stamps an undo with the time it happens, so last-write-wins accepts it', () => {
    const start = initialHistory([rect('a')])
    const s = run(start, apply([{ type: 'shape:update', id: 'a', changes: { x: 50 }, updatedAt: 10, updatedBy: 'me' }]), undo(500))
    expect(s.board.shapes[0].updatedAt).toBe(500)
  })

  it('undoes a group move in one step', () => {
    const start = initialHistory([rect('a'), rect('b')])
    const move: BoardAction[] = [
      { type: 'shape:update', id: 'a', changes: { x: 20 }, updatedAt: 10, updatedBy: 'me' },
      { type: 'shape:update', id: 'b', changes: { x: 20 }, updatedAt: 10, updatedBy: 'me' },
    ]
    const s = run(start, apply(move), undo())
    expect(s.board.shapes.map((shape) => shape.x)).toEqual([0, 0])
    expect(s.past).toHaveLength(0)
  })
})

describe('history: clear', () => {
  it('undoing a clear brings every shape back in the same order', () => {
    const s = run(initialHistory([rect('a'), rect('b')]), apply([{ type: 'board:clear' }]), undo())
    expect(ids(s)).toEqual(['a', 'b'])
  })
})

describe('history: stacks', () => {
  it('a new change after undo clears the redo stack', () => {
    const s = run(
      initialHistory(),
      apply([{ type: 'shape:add', shape: rect('a') }]),
      undo(),
      apply([{ type: 'shape:add', shape: rect('b') }]),
    )
    expect(s.future).toHaveLength(0)
  })

  it('undo with nothing to undo changes nothing', () => {
    const start = initialHistory([rect('a')])
    expect(run(start, undo())).toBe(start)
  })

  it(`keeps at most ${HISTORY_LIMIT} steps`, () => {
    const adds = Array.from({ length: HISTORY_LIMIT + 5 }, (_, i) => apply([{ type: 'shape:add', shape: rect(`s${i}`) }], i))
    expect(run(initialHistory(), ...adds).past).toHaveLength(HISTORY_LIMIT)
  })
})

describe('history: merging', () => {
  const nudge = (time: number): HistoryAction => apply([{ type: 'shape:update', id: 'a', changes: { x: time }, updatedAt: time, updatedBy: 'me' }], time, 'nudge:a')

  it('merges quick repeats with the same key into one step', () => {
    const s = run(initialHistory([rect('a')]), nudge(10), nudge(20), nudge(30))
    expect(s.past).toHaveLength(1)
    expect(run(s, undo()).board.shapes[0].x).toBe(0) // one undo goes all the way back
  })

  it('starts a new step after a pause', () => {
    const s = run(initialHistory([rect('a')]), nudge(10), nudge(10 + MERGE_WINDOW_MS + 1))
    expect(s.past).toHaveLength(2)
  })
})

describe('history: outbox', () => {
  const sent = (s: HistoryState) => s.outbox.map((item) => item.action.type)

  it('queues local changes, numbered in order', () => {
    const s = run(initialHistory(), apply([{ type: 'shape:add', shape: rect('a') }, { type: 'shape:add', shape: rect('b') }]))
    expect(s.outbox.map((item) => item.seq)).toEqual([1, 2])
  })

  it('queues what undo and redo actually do, so they reach everyone else', () => {
    const s = run(initialHistory(), apply([{ type: 'shape:add', shape: rect('a') }]), undo(), redo())
    expect(sent(s)).toEqual(['shape:add', 'shape:delete', 'shape:add'])
  })

  it('never queues remote changes, so nothing echoes back', () => {
    const s = run(initialHistory(), { type: 'remote', action: { type: 'shape:add', shape: rect('theirs') } })
    expect(s.outbox).toEqual([])
  })

  it('skips changes that did nothing', () => {
    const s = run(initialHistory([rect('a')]), apply([{ type: 'shape:add', shape: rect('a') }]), undo())
    expect(s.outbox).toEqual([])
  })

  it('a fresh board from the server clears history but keeps the outbox numbering', () => {
    const s = run(initialHistory(), apply([{ type: 'shape:add', shape: rect('a') }]), { type: 'reset', shapes: [rect('z')] })
    expect(ids(s)).toEqual(['z'])
    expect(s.past).toHaveLength(0)
    expect(run(s, apply([{ type: 'shape:add', shape: rect('b') }])).outbox.at(-1)?.seq).toBe(2)
  })
})

describe('history: remote changes', () => {
  it('applies them without touching your undo history', () => {
    const s = run(initialHistory(), { type: 'remote', action: { type: 'shape:add', shape: rect('theirs') } })
    expect(ids(s)).toEqual(['theirs'])
    expect(s.past).toHaveLength(0)
  })

  it('undo only reverses your own change, leaving theirs alone', () => {
    const s = run(
      initialHistory(),
      apply([{ type: 'shape:add', shape: rect('mine') }]),
      { type: 'remote', action: { type: 'shape:add', shape: rect('theirs') } },
      undo(),
    )
    expect(ids(s)).toEqual(['theirs'])
  })
})
