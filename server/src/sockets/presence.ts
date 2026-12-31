import type { Server, Socket } from 'socket.io'
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from '../../../shared/events.ts'
import { LIMITS } from '../../../shared/limits.ts'
import { cleanName, isBoardPoint, pickColor } from '../../../shared/presence.ts'
import type { Shape } from '../../../shared/types.ts'
import { isShape } from '../../../shared/validate.ts'
import { createLiveRelay } from '../liveRelay.ts'
import { addPresence, colorsTaken, removePresence, renamePresence, usersOn } from '../presence.ts'

type InkroomServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>
type InkroomSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isShortString = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= LIMITS.maxStringLength

/**
 * Clients send cursors and drafts at most every ~50 ms, so passing on at most
 * one per 15 ms leaves room for network jitter while capping floods.
 * Too-soon messages are held, not dropped (see liveRelay.ts).
 */
const LIVE = { minIntervalMs: 15, settleMs: 200 }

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
      // Nothing still waiting for the old board may leak onto the new one.
      cursor.reset()
      draft.reset()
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

  // Volatile while moving (if a connection is busy, an old position is
  // dropped rather than queued); reliable for the final position and for
  // "stopped", which must arrive. The board travels with each message, so a
  // held one can't land on a board this connection has since left.
  const cursor = createLiveRelay<{ boardId: string; userId: string; point: [number, number] | null }>(
    ({ boardId, ...msg }, reliable) => (reliable ? socket.to(boardId) : socket.to(boardId).volatile).emit('cursor:move', msg),
    LIVE,
  )
  const draft = createLiveRelay<{ boardId: string; userId: string; shapes: Shape[] }>(
    ({ boardId, ...msg }, reliable) => (reliable ? socket.to(boardId) : socket.to(boardId).volatile).emit('draft:update', msg),
    LIVE,
  )

  socket.on('cursor:move', (payload) => {
    const { boardId, userId } = socket.data
    if (!boardId || !userId || !isObject(payload)) return
    const { point } = payload
    if (point === null) return cursor.stop({ boardId, userId, point: null }) // "left the board"
    if (!isBoardPoint(point)) return
    cursor.push({ boardId, userId, point: [point[0], point[1]] })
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
    if (list.length === 0) return draft.stop({ boardId, userId, shapes: [] }) // "done"
    const shapes = list.map((s) => (isObject(s) ? { ...s, updatedBy: userId } : s))
    if (!shapes.every(isShape)) return
    draft.push({ boardId, userId, shapes })
  })

  // Closing the tab, refreshing or losing the connection: tell the others.
  socket.on('disconnect', () => {
    cursor.reset()
    draft.reset()
    const boardId = socket.data.boardId
    if (!boardId) return
    removePresence(boardId, socket.id)
    broadcast(boardId)
  })

  return { joined }
}
