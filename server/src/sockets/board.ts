import type { Server, Socket } from 'socket.io'
import { emitAction, type ClientToServerEvents, type ServerToClientEvents, type SocketData, type SyncableAction } from '../../../shared/events.ts'
import { LIMITS } from '../../../shared/limits.ts'
import { cleanName } from '../../../shared/presence.ts'
import type { ShapeChanges } from '../../../shared/types.ts'
import { isBoardId, isShape } from '../../../shared/validate.ts'
import type { Boards } from '../boards.ts'
import { config } from '../config.ts'

export type InkroomServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>
type InkroomSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isShortString = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= LIMITS.maxStringLength

/** A timestamp the server accepts: a real number, not suspiciously far ahead of the server's clock. */
const isAcceptableTime = (t: unknown): t is number => typeof t === 'number' && Number.isFinite(t) && t <= Date.now() + LIMITS.maxClockAheadMs

/** At most one corrective resync per connection per this many ms, so junk can't make the server spam full boards. */
const RESYNC_COOLDOWN_MS = 1000

/** The ids of the connections on a board right now. */
function socketsOn(io: InkroomServer, boardId: string): Set<string> {
  return io.of('/').adapter.rooms.get(boardId) ?? new Set()
}

/**
 * "Saved" messages, so every tab knows exactly which of its changes are in
 * the database. When a save starts, we note how many changes each connection
 * on the board had sent; when the database confirms, each connection is told
 * that number. If nothing changed during the save, everything received so
 * far is saved, so connections get their CURRENT count instead.
 */
export function createSaveNotifier(io: InkroomServer, boards: () => Boards) {
  const countsNow = (boardId: string) => {
    const counts = new Map<string, number>()
    for (const id of socketsOn(io, boardId)) counts.set(id, io.of('/').sockets.get(id)?.data.changes ?? 0)
    return counts
  }
  return {
    onSaveStart: (boardId: string) => countsNow(boardId),
    onSaved: (boardId: string, token: unknown) => {
      const counts = boards().isDirty(boardId) ? (token as Map<string, number>) : countsNow(boardId)
      for (const [id, through] of counts) io.of('/').sockets.get(id)?.emit('board:saved', { through })
    },
  }
}

/**
 * Board events for one connection. The rule: never trust a payload.
 *
 *  - Malformed messages (wrong shape entirely) are dropped silently: a real client never sends them.
 *  - Well-formed changes the server refuses (over a limit, would break a shape)
 *    get the sender a fresh `board:state`, because the sender already applied
 *    the change locally and would otherwise be left out of sync.
 *  - `updatedBy` is always set from the connection, never taken from the
 *    payload, so nobody can pose as another user to win tie-breaks.
 */
export function registerBoardHandlers(
  io: InkroomServer,
  socket: InkroomSocket,
  boards: Boards,
  /** Called after every valid join, e.g. to update presence. */
  onJoin?: (previousBoardId: string | undefined, preferredColor: unknown) => void,
): void {
  let lastResync = 0
  /** Each join gets a number; a slow load for an older join is ignored if a newer one came after it. */
  let joinCount = 0
  socket.data.changes = 0

  /** Sends the sender the board as the server has it. */
  function sendState(): void {
    const boardId = socket.data.boardId
    const board = boardId ? boards.get(boardId) : undefined
    if (board) socket.emit('board:state', { shapes: board.state.shapes, title: board.title, serverTime: Date.now() })
  }

  /** A refused change: put the sender back in sync (rate-limited). */
  function refuse(): void {
    const now = Date.now()
    if (now - lastResync < RESYNC_COOLDOWN_MS) return
    lastResync = now
    sendState()
  }

  /** When the last person leaves a board, save it and let it leave memory. */
  function releaseIfEmpty(boardId: string): void {
    const isEmpty = () => socketsOn(io, boardId).size === 0
    if (isEmpty()) void boards.release(boardId, isEmpty).catch((e: unknown) => console.error('Releasing board failed:', e))
  }

  socket.on('board:join', async (payload) => {
    if (!isObject(payload) || !isBoardId(payload.boardId) || !isShortString(payload.userId)) return
    const name = cleanName(payload.name)
    if (!name) return
    const boardId = payload.boardId
    const join = ++joinCount

    // Load the board first (from memory, or the database). Until it's loaded
    // this connection isn't on any board, so its changes are ignored; the
    // client doesn't send any before the board:state reply anyway.
    try {
      await boards.open(boardId)
    } catch (error) {
      console.error(`Opening board ${boardId} failed:`, error)
      return
    }
    if (join !== joinCount || socket.disconnected) return // superseded, or gone while loading

    // One board per connection: leave the previous room if switching boards.
    const previousBoardId = socket.data.boardId
    if (previousBoardId) void socket.leave(previousBoardId)
    socket.data.boardId = boardId
    socket.data.userId = payload.userId
    socket.data.name = name
    void socket.join(boardId)

    // Late joiners get the whole board straight away, plus the server's clock for syncing theirs.
    sendState()
    onJoin?.(previousBoardId, payload.color)
    if (previousBoardId && previousBoardId !== boardId) releaseIfEmpty(previousBoardId)
  })

  socket.on('disconnect', () => {
    if (socket.data.boardId) releaseIfEmpty(socket.data.boardId)
  })

  /** Counts every change this connection sends, so "saved" messages can say how many are safe. */
  function received(): void {
    socket.data.changes = (socket.data.changes ?? 0) + 1
  }

  /**
   * After handling a change: if it didn't need saving (refused, stale, a
   * duplicate) and nothing else is waiting to be saved, say so straight away,
   * so the sender's "Saving…" doesn't wait for a save that will never come.
   */
  function confirmIfSettled(): void {
    const boardId = socket.data.boardId
    if (boardId && boards.isSettled(boardId)) socket.emit('board:saved', { through: socket.data.changes ?? 0 })
  }

  /** Applies a checked change and passes it to everyone else in the room. */
  function relay(action: SyncableAction): void {
    const boardId = socket.data.boardId
    if (!boardId) return
    const result = boards.apply(boardId, action)
    if (result === 'too-big') return refuse()
    if (result === 'unchanged') return // stale or duplicate: nothing to tell anyone
    // socket.to(room) = everyone in the room EXCEPT the sender, who already has it.
    emitAction(socket.to(boardId), action)
  }

  /** Wraps a change handler: count it, handle it, then confirm if nothing needs saving. */
  function change<A extends unknown[]>(handler: (...args: A) => void) {
    return (...args: A) => {
      if (!socket.data.boardId) return // not on a board yet: not counted, the client doesn't count it either
      received()
      handler(...args)
      confirmIfSettled()
    }
  }

  socket.on(
    'shape:add',
    change((payload) => {
      const boardId = socket.data.boardId
      const userId = socket.data.userId
      const board = boardId ? boards.get(boardId) : undefined
      if (!board || !userId || !isObject(payload) || !isObject(payload.shape)) return

      const shape = { ...payload.shape, updatedBy: userId }
      if (!isShape(shape) || !isAcceptableTime(shape.updatedAt)) return refuse()

      const isNew = !board.state.shapes.some((s) => s.id === shape.id)
      if (isNew && board.state.shapes.length >= config.maxShapesPerBoard) return refuse() // board is full

      const index = Number.isInteger(payload.index) && (payload.index as number) >= 0 ? (payload.index as number) : undefined
      relay({ type: 'shape:add', shape, index })
    }),
  )

  socket.on(
    'shape:update',
    change((payload) => {
      const boardId = socket.data.boardId
      const userId = socket.data.userId
      const board = boardId ? boards.get(boardId) : undefined
      if (!board || !userId || !isObject(payload) || !isShortString(payload.id) || !isObject(payload.changes)) return
      if (!isAcceptableTime(payload.updatedAt)) return refuse()

      const target = board.state.shapes.find((s) => s.id === payload.id)
      if (!target) return // already deleted: nothing to update

      // Check the shape as it WOULD be after the update: an update must never
      // produce a broken shape, or change what a shape is.
      const changes = payload.changes
      if ('id' in changes || 'type' in changes) return refuse()
      if (!isShape({ ...target, ...changes, updatedBy: userId })) return refuse()

      relay({ type: 'shape:update', id: payload.id, changes: changes as ShapeChanges, updatedAt: payload.updatedAt, updatedBy: userId })
    }),
  )

  socket.on(
    'shape:delete',
    change((payload) => {
      if (!isObject(payload) || !isShortString(payload.id)) return
      relay({ type: 'shape:delete', id: payload.id })
    }),
  )

  socket.on(
    'board:clear',
    change(() => relay({ type: 'board:clear' })),
  )
}
