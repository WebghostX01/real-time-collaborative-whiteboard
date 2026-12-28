import type { Server, Socket } from 'socket.io'
import { emitAction, type ClientToServerEvents, type ServerToClientEvents, type SocketData, type SyncableAction } from '../../../shared/events.ts'
import type { ShapeChanges } from '../../../shared/types.ts'
import { isBoardId, isShape } from '../../../shared/validate.ts'
import { applyToBoard, getBoard } from '../store.ts'

type InkroomServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>
type InkroomSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 100

/**
 * Board events for one connection. The rule: never trust a payload. Each one
 * is checked before it's applied, and anything malformed is silently dropped
 * (a real client never sends it, so there's nobody to show an error to).
 */
export function registerBoardHandlers(_io: InkroomServer, socket: InkroomSocket): void {
  socket.on('board:join', (payload) => {
    if (!isObject(payload) || !isBoardId(payload.boardId) || !isNonEmptyString(payload.userId)) return

    // One board per connection: leave the previous room if switching boards.
    if (socket.data.boardId) void socket.leave(socket.data.boardId)
    socket.data.boardId = payload.boardId
    socket.data.userId = payload.userId
    void socket.join(payload.boardId)

    // Late joiners get the whole board straight away.
    socket.emit('board:state', { shapes: getBoard(payload.boardId).shapes, serverTime: Date.now() })
  })

  /** Applies a checked change and passes it to everyone else in the room. */
  function relay(action: SyncableAction): void {
    const boardId = socket.data.boardId
    if (!boardId) return // must join a board first
    if (!applyToBoard(boardId, action)) return // stale or duplicate: nothing to tell anyone
    // socket.to(room) = everyone in the room EXCEPT the sender, who already has it.
    emitAction(socket.to(boardId), action)
  }

  socket.on('shape:add', (payload) => {
    if (!isObject(payload) || !isShape(payload.shape)) return
    const index = Number.isInteger(payload.index) && (payload.index as number) >= 0 ? (payload.index as number) : undefined
    relay({ type: 'shape:add', shape: payload.shape, index })
  })

  socket.on('shape:update', (payload) => {
    if (!isObject(payload) || !isNonEmptyString(payload.id) || !isObject(payload.changes)) return
    if (typeof payload.updatedAt !== 'number' || !Number.isFinite(payload.updatedAt)) return

    // Check the shape as it WOULD be after the update: an update must never
    // produce a broken shape, or change what a shape is.
    const boardId = socket.data.boardId
    const target = boardId ? getBoard(boardId).shapes.find((s) => s.id === payload.id) : undefined
    if (!target) return
    const changes = payload.changes as Record<string, unknown>
    if ('id' in changes || 'type' in changes) return
    if (!isShape({ ...target, ...changes })) return

    relay({ type: 'shape:update', id: payload.id, changes: changes as ShapeChanges, updatedAt: payload.updatedAt })
  })

  socket.on('shape:delete', (payload) => {
    if (!isObject(payload) || !isNonEmptyString(payload.id)) return
    relay({ type: 'shape:delete', id: payload.id })
  })

  socket.on('board:clear', () => relay({ type: 'board:clear' }))
}
