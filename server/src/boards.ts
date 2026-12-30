import { randomBytes } from 'node:crypto'
import { boardReducer, type BoardAction, type BoardState } from '../../shared/board.ts'
import type { BoardSummary } from '../../shared/boardMeta.ts'
import type { Shape } from '../../shared/types.ts'
import { DEFAULT_TITLE, type BoardStore, type StoredBoard } from './storage/types.ts'

/** A board someone has open: the working copy, plus what's needed to save it. */
interface LiveBoard {
  id: string
  state: BoardState
  title: string
  createdAt: number
  updatedAt: number
  /** Approximate size of each shape (JSON characters), to enforce the board size limit cheaply. */
  sizes: Map<string, number>
  bytes: number
  /** Changed since the last save started. */
  dirty: boolean
  /** The save in progress, if any. */
  saving: Promise<void> | null
  timer: ReturnType<typeof setTimeout> | null
  /** When the oldest unsaved change happened, for the "save at least every N seconds" rule. */
  firstDirtyAt: number | null
}

export interface BoardsOptions {
  /** Save this long after the board goes quiet. */
  saveDelayMs: number
  /** ...but never let changes wait longer than this while people keep drawing. */
  maxSaveWaitMs: number
  maxBoardBytes: number
  /** If a save fails (database unreachable), try again after this long. Default 5 s. */
  retryMs?: number
  /** Called when a save starts; whatever it returns is passed back to `onSaved`. */
  onSaveStart?: (boardId: string) => unknown
  /** Called when a save has been confirmed by the store. */
  onSaved?: (boardId: string, token: unknown) => void
}

export type ApplyResult = 'applied' | 'unchanged' | 'too-big'

/** How much a shape adds to a board's size. */
const sizeOf = (shape: Shape) => JSON.stringify(shape).length

const DEFAULT_RETRY_MS = 5000

/**
 * The boards people have open. The working copy lives in memory, so changes
 * are applied instantly; saving happens in the background:
 *
 *  - after `saveDelayMs` of quiet, and at least every `maxSaveWaitMs` while busy
 *  - straight away when the last person leaves (then the board leaves memory)
 *  - for every board, when the server shuts down
 *
 * The server is the only writer, so there's nothing to merge: each save
 * simply replaces the stored board with the working copy.
 */
export class Boards {
  private live = new Map<string, LiveBoard>()
  private loading = new Map<string, Promise<LiveBoard>>()
  private store: BoardStore
  private options: BoardsOptions

  constructor(store: BoardStore, options: BoardsOptions) {
    this.store = store
    this.options = options
  }

  /** Boards currently in memory (for tests and logs). */
  get openCount(): number {
    return this.live.size
  }

  /** A board that's open, or undefined. */
  get(id: string): LiveBoard | undefined {
    return this.live.get(id)
  }

  /**
   * Opens a board: from memory if it's already open, otherwise from the store.
   * Two people opening the same board at once share ONE load.
   */
  async open(id: string): Promise<LiveBoard> {
    const open = this.live.get(id)
    if (open) return open
    const inFlight = this.loading.get(id)
    if (inFlight) return inFlight

    const load = this.store
      .load(id)
      .then((stored) => {
        const now = Date.now()
        const board = this.toLive(stored ?? { id, title: DEFAULT_TITLE, shapes: [], createdAt: now, updatedAt: now })
        this.live.set(id, board)
        return board
      })
      .finally(() => this.loading.delete(id))
    this.loading.set(id, load)
    return load
  }

  /** Creates a new, empty board and saves it straight away, so it exists before anyone opens it. */
  async create(title: string): Promise<BoardSummary> {
    const now = Date.now()
    // 9 random bytes -> 12 URL-safe characters: the same format as client-made ids.
    const id = randomBytes(9).toString('base64url')
    await this.store.save({ id, title, shapes: [], createdAt: now, updatedAt: now })
    return { id, title, shapeCount: 0, createdAt: now, updatedAt: now }
  }

  /** What the API says about a board: from memory if it's open, else from the store. Null if it doesn't exist. */
  async summary(id: string): Promise<BoardSummary | null> {
    const board = this.live.get(id) ?? (this.loading.has(id) ? await this.open(id) : null)
    if (board) return { id, title: board.title, shapeCount: board.state.shapes.length, createdAt: board.createdAt, updatedAt: board.updatedAt }
    const stored = await this.store.load(id)
    return stored && { id, title: stored.title, shapeCount: stored.shapes.length, createdAt: stored.createdAt, updatedAt: stored.updatedAt }
  }

  /**
   * Renames a board. An open board is renamed in memory and saved like any
   * other change; one nobody has open is renamed in the store directly.
   * Returns false if the board doesn't exist.
   */
  async rename(id: string, title: string): Promise<boolean> {
    const board = this.live.get(id) ?? (this.loading.has(id) ? await this.open(id) : null)
    if (board) {
      board.title = title
      board.updatedAt = Date.now()
      this.markDirty(board)
      return true
    }
    const stored = await this.store.load(id)
    if (!stored) return false
    await this.store.save({ ...stored, title, updatedAt: Date.now() })
    return true
  }

  /** Applies a change to an open board with the shared reducer, and schedules a save. */
  apply(id: string, action: BoardAction): ApplyResult {
    const board = this.live.get(id)
    if (!board) return 'unchanged'
    const after = boardReducer(board.state, action)
    if (after === board.state) return 'unchanged' // stale or duplicate

    // Work out the new size before committing to the change.
    const sizes = new Map(board.sizes)
    if (action.type === 'shape:add' || action.type === 'shape:update') {
      const id = action.type === 'shape:add' ? action.shape.id : action.id
      const shape = after.shapes.find((s) => s.id === id)
      if (shape) sizes.set(id, sizeOf(shape))
    } else if (action.type === 'shape:delete') {
      sizes.delete(action.id)
    } else {
      sizes.clear()
      for (const s of after.shapes) sizes.set(s.id, sizeOf(s))
    }
    let bytes = 0
    for (const n of sizes.values()) bytes += n
    // Refuse growth past the limit; anything that shrinks the board is always fine.
    if (bytes > this.options.maxBoardBytes && bytes > board.bytes) return 'too-big'

    board.state = after
    board.sizes = sizes
    board.bytes = bytes
    board.updatedAt = Date.now()
    this.markDirty(board)
    return 'applied'
  }

  /** Nothing unsaved and no save running: every change so far is in the store. */
  isSettled(id: string): boolean {
    const board = this.live.get(id)
    return !board || (!board.dirty && board.saving === null)
  }

  isDirty(id: string): boolean {
    return this.live.get(id)?.dirty ?? false
  }

  /** Saves now if there's anything unsaved, waiting for a save already running first. */
  async save(id: string): Promise<void> {
    const board = this.live.get(id)
    if (!board) return
    while (board.saving) await board.saving
    if (!board.dirty) return

    if (board.timer) clearTimeout(board.timer)
    board.timer = null
    board.firstDirtyAt = null
    board.dirty = false // changes from now on belong to the NEXT save

    const token = this.options.onSaveStart?.(id)
    const snapshot: StoredBoard = {
      id,
      title: board.title,
      shapes: board.state.shapes, // the reducer never mutates, so this array won't change under us
      createdAt: board.createdAt,
      updatedAt: board.updatedAt,
    }
    board.saving = this.store.save(snapshot).then(
      () => {
        board.saving = null
        this.options.onSaved?.(id, token)
      },
      (error: unknown) => {
        board.saving = null
        const retry = this.options.retryMs ?? DEFAULT_RETRY_MS
        console.error(`Saving board ${id} failed, retrying in ${retry / 1000}s:`, error)
        this.markDirty(board, retry)
      },
    )
    await board.saving
  }

  /**
   * Called when someone leaves: once the board is saved, drop it from memory
   * if it's still empty (nobody rejoined during the save) and nothing new is unsaved.
   */
  async release(id: string, isEmpty: () => boolean): Promise<void> {
    await this.save(id)
    const board = this.live.get(id)
    if (board && isEmpty() && !board.dirty && !board.saving) {
      if (board.timer) clearTimeout(board.timer)
      this.live.delete(id)
    }
  }

  /** Saves every board with unsaved changes: for shutting down without losing anything. */
  async saveAll(): Promise<void> {
    await Promise.all([...this.live.keys()].map((id) => this.save(id)))
  }

  /** For tests: drop every open board without saving. */
  clear(): void {
    for (const board of this.live.values()) if (board.timer) clearTimeout(board.timer)
    this.live.clear()
  }

  private markDirty(board: LiveBoard, delay = this.options.saveDelayMs): void {
    board.dirty = true
    const now = Date.now()
    board.firstDirtyAt ??= now
    // Wait for quiet, but never past the maximum wait since the first unsaved change.
    const untilMax = board.firstDirtyAt + this.options.maxSaveWaitMs - now
    const wait = Math.max(0, Math.min(delay, untilMax))
    if (board.timer) clearTimeout(board.timer)
    board.timer = setTimeout(() => void this.save(board.id), wait)
  }

  private toLive(stored: StoredBoard): LiveBoard {
    const sizes = new Map(stored.shapes.map((s) => [s.id, sizeOf(s)] as const))
    let bytes = 0
    for (const n of sizes.values()) bytes += n
    return {
      id: stored.id,
      state: { shapes: stored.shapes },
      title: stored.title,
      createdAt: stored.createdAt,
      updatedAt: stored.updatedAt,
      sizes,
      bytes,
      dirty: false,
      saving: null,
      timer: null,
      firstDirtyAt: null,
    }
  }
}
