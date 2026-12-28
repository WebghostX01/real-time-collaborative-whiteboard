import type { Server, Socket } from 'socket.io'
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from '../../../shared/events.ts'
import { LIMITS } from '../../../shared/limits.ts'
import { cleanName, isBoardPoint, pickColor } from '../../../shared/presence.ts'
import { isShape } from '../../../shared/validate.ts'
import { addPresence, colorsTaken, removePresence, renamePresence, usersOn } from '../presence.ts'

type InkroomServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>
type InkroomSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isShortString = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= LIMITS.maxStringLength

/**
 * Clients send cursors and drafts at most every ~50 ms. Anything much faster
 * is a bug or a flood, and is dropped rather than passed on to everyone.
 */
const MIN_LIVE_INTERVAL_MS = 15

/**
 * Presence for one connection: who's on the board, with their name and colour.
 * The board handlers validate `board:join` and call `joined` afterwards, so
 * there's exactly one place that decides whether a join is valid.
 */
export function registerPresenceHandlers(io: InkroomServer, socket: InkroomSocket) {
  /** Tells everyone on a board (including the sender) who's there now. */
  function broadcast(boardId: string): void {
    io.to(boardId).emit('presence:update', { users: usersOn(boardId) })
  }

  /** Called after a valid join, with the board this connection was on before (if any). */
  function joined(previousBoardId: string | undefined, preferredColor: unknown): void {
    const { boardId, userId, name } = socket.data
    if (!boardId || !userId || !name) return

    if (previousBoardId) {
      removePresence(previousBoardId, socket.id)
      if (previousBoardId !== boardId) broadcast(previousBoardId)
    }

    // The server hands out colours, so nobody on a board shares one while free ones remain.
    const color = pickColor(colorsTaken(boardId, userId), preferredColor)
    socket.data.color = color
    addPresence(boardId, socket.id, { id: userId, name, color })
    broadcast(boardId)
  }

  socket.on('user:update', (payload) => {
    const boardId = socket.data.boardId
    const name = cleanName((payload as { name?: unknown } | null)?.name)
    if (!boardId || !name || name === socket.data.name) return
    socket.data.name = name
    renamePresence(boardId, socket.id, name)
    broadcast(boardId)
  })

  // ── Live activity ─────────────────────────────────────────────────────
  // Cursors, selections and drafts are only passed on, never stored: they mean
  // nothing once someone leaves, and clients drop them for anyone no longer
  // in the presence list. The sender's id comes from the connection, so
  // nobody can move someone else's cursor.

  let lastCursor = 0
  let lastDraft = 0

  /** True if this event came too soon after the previous one of its kind. */
  function tooSoon(last: number): boolean {
    return Date.now() - last < MIN_LIVE_INTERVAL_MS
  }

  socket.on('cursor:move', (payload) => {
    const { boardId, userId } = socket.data
    if (!boardId || !userId || !isObject(payload)) return
    const { point } = payload
    if (point === null) {
      // "Left the board" must arrive, so it isn't volatile.
      socket.to(boardId).emit('cursor:move', { userId, point: null })
      return
    }
    if (!isBoardPoint(point) || tooSoon(lastCursor)) return
    lastCursor = Date.now()
    // Volatile: if the connection is busy, drop this position rather than
    // queue it. Only the newest position matters.
    socket.to(boardId).volatile.emit('cursor:move', { userId, point: [point[0], point[1]] })
  })

  socket.on('selection:change', (payload) => {
    const { boardId, userId } = socket.data
    if (!boardId || !userId || !isObject(payload)) return
    const { ids } = payload
    if (!Array.isArray(ids) || ids.length > LIMITS.maxShapesPerBoard || !ids.every(isShortString)) return
    socket.to(boardId).emit('selection:change', { userId, ids })
  })

  socket.on('draft:update', (payload) => {
    const { boardId, userId } = socket.data
    if (!boardId || !userId || !isObject(payload)) return
    const list = payload.shapes
    if (!Array.isArray(list) || list.length > LIMITS.maxLiveShapes) return
    if (list.length === 0) {
      // "Done" must arrive, so it isn't volatile.
      socket.to(boardId).emit('draft:update', { userId, shapes: [] })
      return
    }
    if (tooSoon(lastDraft)) return
    const shapes = list.map((s) => (isObject(s) ? { ...s, updatedBy: userId } : s))
    if (!shapes.every(isShape)) return
    lastDraft = Date.now()
    socket.to(boardId).volatile.emit('draft:update', { userId, shapes })
  })

  // Closing the tab, refreshing or losing the connection: tell the others.
  socket.on('disconnect', () => {
    const boardId = socket.data.boardId
    if (!boardId) return
    removePresence(boardId, socket.id)
    broadcast(boardId)
  })

  return { joined }
}
