import type { Shape } from '../../../shared/types.ts'

/** A board as it's saved: everything needed to bring it back after a restart. */
export interface StoredBoard {
  id: string
  title: string
  shapes: Shape[]
  /** ms since epoch */
  createdAt: number
  /** ms since epoch: the last time anything on it changed */
  updatedAt: number
}

/**
 * Where boards are kept between restarts. The rest of the server only talks
 * to this interface, so it never knows (or cares) whether it's MongoDB or memory.
 */
export interface BoardStore {
  /** "memory" or "mongodb", for the startup log. */
  readonly kind: string
  /** The saved board, or null if it has never been saved. */
  load(id: string): Promise<StoredBoard | null>
  /** Saves the whole board, replacing what was there. */
  save(board: StoredBoard): Promise<void>
  close(): Promise<void>
}

export { DEFAULT_TITLE } from '../../../shared/boardMeta.ts'
