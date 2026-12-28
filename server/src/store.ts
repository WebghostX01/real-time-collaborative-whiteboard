import { boardReducer, type BoardAction, type BoardState } from '../../shared/board.ts'

/**
 * Boards kept in memory: board id -> board. A server restart forgets them;
 * MongoDB takes over in Phase 4.
 */
const boards = new Map<string, BoardState>()

const EMPTY: BoardState = { shapes: [] }

export function getBoard(boardId: string): BoardState {
  return boards.get(boardId) ?? EMPTY
}

/**
 * Applies a change with the SAME reducer the browser uses.
 * Returns true if the board actually changed (a stale or duplicate change returns false).
 */
export function applyToBoard(boardId: string, action: BoardAction): boolean {
  const before = getBoard(boardId)
  const after = boardReducer(before, action)
  if (after === before) return false
  boards.set(boardId, after)
  return true
}

/** For tests: start from a clean slate. */
export function resetBoards(): void {
  boards.clear()
}
