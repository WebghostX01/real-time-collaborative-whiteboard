import type { BoardStore, StoredBoard } from './types.ts'

/**
 * Keeps saved boards in memory: for local development without a database,
 * and for tests. A restart of the process forgets everything, but a new
 * server given the SAME store (as the tests do) finds its boards again.
 */
export class MemoryStore implements BoardStore {
  readonly kind = 'memory'
  private boards = new Map<string, StoredBoard>()
  /** How many times each board was loaded, so tests can check boards load only once. */
  readonly loads = new Map<string, number>()

  async load(id: string): Promise<StoredBoard | null> {
    this.loads.set(id, (this.loads.get(id) ?? 0) + 1)
    const board = this.boards.get(id)
    return board ? structuredClone(board) : null
  }

  async save(board: StoredBoard): Promise<void> {
    // A copy, so later changes to the live board can't reach into the "saved" one.
    this.boards.set(board.id, structuredClone(board))
  }

  async close(): Promise<void> {}

  /** For tests: forget everything. */
  clear(): void {
    this.boards.clear()
    this.loads.clear()
  }
}
