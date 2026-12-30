import { createServer } from 'node:http'
import express from 'express'
import { Server } from 'socket.io'
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from '../../shared/events.ts'
import { Boards, type BoardsOptions } from './boards.ts'
import { config } from './config.ts'
import { createSaveNotifier, registerBoardHandlers } from './sockets/board.ts'
import { registerPresenceHandlers } from './sockets/presence.ts'
import { MemoryStore } from './storage/memoryStore.ts'
import { MongoStore } from './storage/mongoStore.ts'
import type { BoardStore } from './storage/types.ts'

export interface ServerOptions extends Partial<Pick<BoardsOptions, 'saveDelayMs' | 'maxSaveWaitMs' | 'maxBoardBytes' | 'retryMs'>> {
  /** Where boards are saved. Defaults to memory. */
  store?: BoardStore
}

/**
 * Builds the app: Express for plain HTTP (a health check now, REST routes
 * next) and Socket.IO on the same server for live changes.
 * Exported as a function so tests can start a fresh server on a random port,
 * and restart one on the same store to prove boards survive.
 */
export function createInkroomServer(options: ServerOptions = {}) {
  const store = options.store ?? new MemoryStore()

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

  const notifier = createSaveNotifier(io, () => boards)
  const boards: Boards = new Boards(store, {
    saveDelayMs: options.saveDelayMs ?? config.saveDelayMs,
    maxSaveWaitMs: options.maxSaveWaitMs ?? config.maxSaveWaitMs,
    maxBoardBytes: options.maxBoardBytes ?? config.maxBoardBytes,
    retryMs: options.retryMs,
    ...notifier,
  })

  io.on('connection', (socket) => {
    const presence = registerPresenceHandlers(io, socket)
    registerBoardHandlers(io, socket, boards, presence.joined)
  })

  /** Stops taking connections, then saves every board with unsaved changes. */
  async function shutdown(): Promise<void> {
    await io.close() // disconnects everyone (each board left empty starts saving) and closes the HTTP server
    await boards.saveAll()
    await store.close()
  }

  return { app, httpServer, io, boards, store, shutdown }
}

// Start listening only when run directly (`node src/index.ts`), not when a test imports this file.
if (import.meta.main) {
  let store: BoardStore
  if (config.mongoUri) {
    store = await MongoStore.connect(config.mongoUri, config.mongoDb)
    console.log(`Boards are saved to MongoDB (database "${config.mongoDb}").`)
  } else {
    store = new MemoryStore()
    console.log('No MONGODB_URI set: boards are kept in memory and lost when the server stops.')
  }

  const server = createInkroomServer({ store })
  server.httpServer.listen(config.port, () => {
    console.log(`Inkroom server listening on http://localhost:${config.port}`)
  })

  // Hosts stop a server with SIGTERM (Ctrl+C sends SIGINT): save everything first.
  let stopping = false
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      if (stopping) return
      stopping = true
      console.log('Saving boards before shutting down...')
      server.shutdown().then(
        () => process.exit(0),
        (error: unknown) => {
          console.error('Shutdown failed:', error)
          process.exit(1)
        },
      )
    })
  }
}
