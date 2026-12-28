import { createServer } from 'node:http'
import express from 'express'
import { Server } from 'socket.io'
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from '../../shared/events.ts'
import { config } from './config.ts'
import { registerBoardHandlers } from './sockets/board.ts'
import { registerPresenceHandlers } from './sockets/presence.ts'

/**
 * Builds the app: Express for plain HTTP (a health check now, REST routes in
 * Phase 4) and Socket.IO on the same server for live changes.
 * Exported as a function so tests can start a fresh server on a random port.
 */
export function createInkroomServer() {
  const app = express()
  // Hosts like Render ping this to know the server is up.
  app.get('/health', (_req, res) => {
    res.json({ ok: true })
  })

  const httpServer = createServer(app)
  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(httpServer, {
    cors: { origin: config.clientOrigin },
    maxHttpBufferSize: config.maxMessageBytes,
  })

  io.on('connection', (socket) => {
    const presence = registerPresenceHandlers(io, socket)
    registerBoardHandlers(io, socket, presence.joined)
  })

  return { app, httpServer, io }
}

// Start listening only when run directly (`node src/index.ts`), not when a test imports this file.
if (import.meta.main) {
  const { httpServer } = createInkroomServer()
  httpServer.listen(config.port, () => {
    console.log(`Inkroom server listening on http://localhost:${config.port}`)
  })
}
