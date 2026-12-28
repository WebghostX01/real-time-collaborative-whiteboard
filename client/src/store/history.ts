import type { Shape, ShapeChanges } from '@shared/types'
import { boardReducer, isNewer, type BoardAction, type BoardState } from './boardReducer'

/**
 * Undo by inverse operations.
 *
 * Instead of saving a copy of the whole board at every step, each change is
 * recorded with its INVERSE: add <-> delete, "move here" <-> "move back".
 * Undo applies the inverse as an ordinary action.
 *
 * Why: in multiplayer, restoring an old copy of the board would also wipe out
 * everything other people did since. Inverses only touch your own changes,
 * and they're normal shape:add / shape:update / shape:delete events, so in
 * Phase 2 they sync to everyone like any other change.
 */

/** One undo step: the actions that reverse it. */
export interface HistoryEntry {
  inverse: BoardAction[]
  /** Steps with the same key, close together in time, merge into one (e.g. held arrow keys). */
  mergeKey?: string
  time: number
}

/** A local change waiting to be sent to the server. `seq` only ever grows, so the sender knows what's new. */
export interface OutboxItem {
  seq: number
  action: BoardAction
}

export interface HistoryState {
  board: BoardState
  past: HistoryEntry[]
  future: HistoryEntry[]
  /**
   * The outbox: every change made HERE (including undo/redo, whose actions are
   * only known inside this reducer). An effect sends new items to the server.
   * Remote changes never land here, which is what makes echo loops impossible.
   */
  outbox: OutboxItem[]
}

/**
 * `time` (server time) and `userId` come in with the action, rather than being
 * read in here, so the reducer stays pure: same input, same output, easy to test.
 */
export type HistoryAction =
  | { type: 'apply'; actions: BoardAction[]; mergeKey?: string; time: number }
  | { type: 'undo'; time: number; userId: string }
  | { type: 'redo'; time: number; userId: string }
  /** A change from another user: applied, but never recorded in your history or sent back out. */
  | { type: 'remote'; action: BoardAction }
  /** A whole fresh board from the server (on join or reconnect): replaces the board and starts history over. */
  | { type: 'reset'; shapes: Shape[] }

/** How many undo steps to keep. */
export const HISTORY_LIMIT = 100
/** Same-key steps closer together than this (ms) merge into one. */
export const MERGE_WINDOW_MS = 1000

/** How many sent changes the outbox remembers (the sender only needs the newest ones). */
const OUTBOX_LIMIT = 200

export function initialHistory(shapes: Shape[] = []): HistoryState {
  return { board: { shapes }, past: [], future: [], outbox: [] }
}

/** Adds actions to the outbox, numbered after the last one. */
function enqueue(outbox: OutboxItem[], actions: BoardAction[]): OutboxItem[] {
  let seq = outbox.at(-1)?.seq ?? 0
  const added = actions.map((action) => ({ seq: ++seq, action }))
  return [...outbox, ...added].slice(-OUTBOX_LIMIT)
}

/** The action(s) that would undo `action`, worked out from the board just before it's applied. */
export function invert(action: BoardAction, board: BoardState): BoardAction[] {
  switch (action.type) {
    case 'shape:add':
      // Already there means the add will do nothing, so there's nothing to undo.
      if (board.shapes.some((s) => s.id === action.shape.id)) return []
      return [{ type: 'shape:delete', id: action.shape.id }]

    case 'shape:delete': {
      const index = board.shapes.findIndex((s) => s.id === action.id)
      if (index === -1) return []
      // Remember where it was in the stack, so it comes back at the same depth.
      return [{ type: 'shape:add', shape: board.shapes[index], index }]
    }

    case 'shape:update': {
      const target = board.shapes.find((s) => s.id === action.id)
      if (!target || !isNewer(action, target)) return [] // will be ignored: nothing to undo
      // Restore exactly the fields this update changes, nothing more.
      const before: Record<string, unknown> = {}
      for (const key of Object.keys(action.changes)) before[key] = target[key as keyof Shape]
      // Who and when are filled in when the undo actually happens (see `stamp`).
      return [{ type: 'shape:update', id: action.id, changes: before as ShapeChanges, updatedAt: 0, updatedBy: '' }]
    }

    case 'board:clear':
      // Put every shape back, in the same order.
      return board.shapes.map((shape) => ({ type: 'shape:add', shape }))

    case 'board:state':
      return [{ type: 'board:state', shapes: board.shapes }]
  }
}

/**
 * Applies actions in order and collects what undoes them all. The inverses
 * come back in reverse order: the last change has to be undone first.
 */
export function applyAll(board: BoardState, actions: BoardAction[]): { board: BoardState; inverse: BoardAction[] } {
  let current = board
  const inverse: BoardAction[] = []
  for (const action of actions) {
    inverse.unshift(...invert(action, current))
    current = boardReducer(current, action)
  }
  return { board: current, inverse }
}

/**
 * Gives updates a fresh timestamp and author. An undo happens *now*, by *you*,
 * so it must count as the newest write, or last-write-wins would throw it away.
 */
function stamp(actions: BoardAction[], time: number, userId: string): BoardAction[] {
  return actions.map((a) => (a.type === 'shape:update' ? { ...a, updatedAt: time, updatedBy: userId } : a))
}

const pushCapped = (stack: HistoryEntry[], entry: HistoryEntry) => [...stack.slice(-(HISTORY_LIMIT - 1)), entry]

export function historyReducer(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case 'apply': {
      const { board, inverse } = applyAll(state.board, action.actions)
      if (inverse.length === 0) return board === state.board ? state : { ...state, board } // nothing undoable happened

      const last = state.past.at(-1)
      const merges = action.mergeKey !== undefined && last?.mergeKey === action.mergeKey && action.time - last.time < MERGE_WINDOW_MS

      const entry: HistoryEntry = merges
        ? // Undo the newest part first, then the older part: one step for the whole run.
          { inverse: [...inverse, ...last.inverse], mergeKey: action.mergeKey, time: action.time }
        : { inverse, mergeKey: action.mergeKey, time: action.time }

      const past = merges ? [...state.past.slice(0, -1), entry] : pushCapped(state.past, entry)
      // A new change after undoing makes the undone steps unreachable, like in any editor.
      return { board, past, future: [], outbox: enqueue(state.outbox, action.actions) }
    }

    case 'undo':
    case 'redo': {
      const from = action.type === 'undo' ? state.past : state.future
      const entry = from.at(-1)
      if (!entry) return state

      // Applying an entry gives us the inverse of the inverse: exactly what we need to go the other way.
      const applied = stamp(entry.inverse, action.time, action.userId)
      const { board, inverse } = applyAll(state.board, applied)
      const opposite: HistoryEntry = { inverse, time: action.time }
      const remaining = from.slice(0, -1)
      // If others already removed everything this step touched, there's nothing to go back to (or to send).
      const to = action.type === 'undo' ? state.future : state.past
      const nextTo = inverse.length > 0 ? pushCapped(to, opposite) : to
      // Undo and redo are ordinary changes to everyone else: send them like any other.
      const outbox = inverse.length > 0 ? enqueue(state.outbox, applied) : state.outbox

      return action.type === 'undo'
        ? { board, past: remaining, future: nextTo, outbox }
        : { board, past: nextTo, future: remaining, outbox }
    }

    case 'remote':
      return { ...state, board: boardReducer(state.board, action.action) }

    case 'reset':
      // Old undo steps refer to a board we no longer have, so they go. The outbox stays: its numbering must keep growing.
      return { ...state, board: { shapes: action.shapes }, past: [], future: [] }
  }
}
