import { createServer } from 'node:http'
import express from 'express'
import { Server } from 'socket.io'
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from '../../shared/events.ts'
import { Boards, type BoardsOptions } from './boards.ts'
import { config } from './config.ts'
import type { RateLimitOptions } from './rateLimit.ts'
import { boardsRouter } from './routes/boards.ts'
import { createSaveNotifier, registerBoardHandlers } from './sockets/board.ts'
import { registerPresenceHandlers } from './sockets/presence.ts'
import { MemoryStore } from './storage/memoryStore.ts'
import { MongoStore } from './storage/mongoStore.ts'
import type { BoardStore } from './storage/types.ts'

export interface ServerOptions extends Partial<Pick<BoardsOptions, 'saveDelayMs' | 'maxSaveWaitMs' | 'maxBoardBytes' | 'retryMs'>> {
  /** Where boards are saved. Defaults to memory. */
  store?: BoardStore
  /** REST API rate limit (tests use a small one). */
  apiRateLimit?: RateLimitOptions
  /** Websites allowed to connect (tests set a list). Defaults to CLIENT_ORIGIN. */
  clientOrigin?: string[] | true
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
  // Behind a host's proxy (Render), trust it to say who the real client is, for rate limiting.
  if (config.isProduction) app.set('trust proxy', 1)
  app.disable('x-powered-by')

  // Hosts like Render ping this to know the server is up.
  app.get('/health', (_req, res) => {
    res.json({ ok: true })
  })

  // The app runs on another address (Netlify/Vercel) than this server, so the
  // browser needs permission (CORS) to call the API. Only allowed origins get it.
  const origins = options.clientOrigin ?? config.clientOrigin
  const isAllowed = (origin: string) => origins === true || origins.includes(origin)

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin
    if (origin && isAllowed(origin)) {
      res.set('Access-Control-Allow-Origin', origin)
      res.set('Vary', 'Origin')
      res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS')
      res.set('Access-Control-Allow-Headers', 'Content-Type')
      res.set('Access-Control-Max-Age', '600')
    }
    if (req.method === 'OPTIONS') return void res.sendStatus(204) // the browser's "may I?" check
    next()
  })

  const httpServer = createServer(app)
  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(httpServer, {
    cors: { origin: origins },
    // CORS only covers the HTTP fallback: browsers don't apply it to WebSockets.
    // So check the Origin header on every connection, whatever the transport.
    // Requests with no Origin aren't from a web page (CORS couldn't stop those anyway).
    allowRequest: (req, callback) => {
      const origin = req.headers.origin
      callback(null, !origin || isAllowed(origin))
    },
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

  app.use('/api/boards', boardsRouter(boards, io, options.apiRateLimit ?? config.apiRateLimit))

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
