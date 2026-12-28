import type { Server, Socket } from 'socket.io'
import { emitAction, type ClientToServerEvents, type ServerToClientEvents, type SocketData, type SyncableAction } from '../../../shared/events.ts'
import { LIMITS } from '../../../shared/limits.ts'
import { cleanName } from '../../../shared/presence.ts'
import type { ShapeChanges } from '../../../shared/types.ts'
import { isBoardId, isShape } from '../../../shared/validate.ts'
import { config } from '../config.ts'
import { applyToBoard, getBoard } from '../store.ts'

type InkroomServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>
type InkroomSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isShortString = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= LIMITS.maxStringLength

/** A timestamp the server accepts: a real number, not suspiciously far ahead of the server's clock. */
const isAcceptableTime = (t: unknown): t is number => typeof t === 'number' && Number.isFinite(t) && t <= Date.now() + LIMITS.maxClockAheadMs

/** At most one corrective resync per connection per this many ms, so junk can't make the server spam full boards. */
const RESYNC_COOLDOWN_MS = 1000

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
  _io: InkroomServer,
  socket: InkroomSocket,
  /** Called after every valid join, e.g. to update presence. */
  onJoin?: (previousBoardId: string | undefined, preferredColor: unknown) => void,
): void {
  let lastResync = 0

  /** Sends the sender the board as the server has it. */
  function sendState(): void {
    const boardId = socket.data.boardId
    if (boardId) socket.emit('board:state', { shapes: getBoard(boardId).shapes, serverTime: Date.now() })
  }

  /** A refused change: put the sender back in sync (rate-limited). */
  function refuse(): void {
    const now = Date.now()
    if (now - lastResync < RESYNC_COOLDOWN_MS) return
    lastResync = now
    sendState()
  }

  socket.on('board:join', (payload) => {
    if (!isObject(payload) || !isBoardId(payload.boardId) || !isShortString(payload.userId)) return
    const name = cleanName(payload.name)
    if (!name) return

    // One board per connection: leave the previous room if switching boards.
    const previousBoardId = socket.data.boardId
    if (previousBoardId) void socket.leave(previousBoardId)
    socket.data.boardId = payload.boardId
    socket.data.userId = payload.userId
    socket.data.name = name
    void socket.join(payload.boardId)

    // Late joiners get the whole board straight away, plus the server's clock for syncing theirs.
    sendState()
    onJoin?.(previousBoardId, payload.color)
  })

  /** Applies a checked change and passes it to everyone else in the room. */
  function relay(action: SyncableAction): void {
    const boardId = socket.data.boardId
    if (!boardId) return
    if (!applyToBoard(boardId, action)) return // stale or duplicate: nothing to tell anyone
    // socket.to(room) = everyone in the room EXCEPT the sender, who already has it.
    emitAction(socket.to(boardId), action)
  }

  socket.on('shape:add', (payload) => {
    const boardId = socket.data.boardId
    const userId = socket.data.userId
    if (!boardId || !userId || !isObject(payload) || !isObject(payload.shape)) return

    const shape = { ...payload.shape, updatedBy: userId }
    if (!isShape(shape) || !isAcceptableTime(shape.updatedAt)) return refuse()

    const board = getBoard(boardId)
    const isNew = !board.shapes.some((s) => s.id === shape.id)
    if (isNew && board.shapes.length >= config.maxShapesPerBoard) return refuse() // board is full

    const index = Number.isInteger(payload.index) && (payload.index as number) >= 0 ? (payload.index as number) : undefined
    relay({ type: 'shape:add', shape, index })
  })

  socket.on('shape:update', (payload) => {
    const boardId = socket.data.boardId
    const userId = socket.data.userId
    if (!boardId || !userId || !isObject(payload) || !isShortString(payload.id) || !isObject(payload.changes)) return
    if (!isAcceptableTime(payload.updatedAt)) return refuse()

    const target = getBoard(boardId).shapes.find((s) => s.id === payload.id)
    if (!target) return // already deleted: nothing to update

    // Check the shape as it WOULD be after the update: an update must never
    // produce a broken shape, or change what a shape is.
    const changes = payload.changes
    if ('id' in changes || 'type' in changes) return refuse()
    if (!isShape({ ...target, ...changes, updatedBy: userId })) return refuse()

    relay({ type: 'shape:update', id: payload.id, changes: changes as ShapeChanges, updatedAt: payload.updatedAt, updatedBy: userId })
  })

  socket.on('shape:delete', (payload) => {
    if (!isObject(payload) || !isShortString(payload.id)) return
    relay({ type: 'shape:delete', id: payload.id })
  })

  socket.on('board:clear', () => relay({ type: 'board:clear' }))
}
