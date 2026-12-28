import type { Server, Socket } from 'socket.io'
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from '../../../shared/events.ts'
import { cleanName, pickColor } from '../../../shared/presence.ts'
import { addPresence, colorsTaken, removePresence, renamePresence, usersOn } from '../presence.ts'

type InkroomServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>
type InkroomSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>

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

  // Closing the tab, refreshing or losing the connection: tell the others.
  socket.on('disconnect', () => {
    const boardId = socket.data.boardId
    if (!boardId) return
    removePresence(boardId, socket.id)
    broadcast(boardId)
  })

  return { joined }
}
