// Shared setup for the integration tests: a real server on a random port and
// real Socket.IO clients. Nothing is mocked.

import type { AddressInfo } from 'node:net'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, afterEach, beforeAll } from 'vitest'
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/events.ts'
import { createInkroomServer, type ServerOptions } from '../src/index.ts'
import { resetPresence } from '../src/presence.ts'
import { MemoryStore } from '../src/storage/memoryStore.ts'

export type Client = Socket<ServerToClientEvents, ClientToServerEvents>
type Payload<E extends keyof ServerToClientEvents> = Parameters<ServerToClientEvents[E]>[0]

export const TIMEOUT = Symbol('timeout')
/** How long to wait before deciding an event is NOT coming. */
export const QUIET_MS = 200

/**
 * Starts a fresh server for the test file and closes every client after each
 * test. Call once at the top of a test file.
 */
export function useTestServer(options: ServerOptions = {}) {
  const store = new MemoryStore()
  const server = createInkroomServer({ store, ...options })
  const clients: Client[] = []
  let url = ''

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.httpServer.listen(0, resolve))
    url = `http://localhost:${(server.httpServer.address() as AddressInfo).port}`
  })

  afterEach(async () => {
    for (const c of clients) c.close()
    clients.length = 0
    // Let the server notice the disconnects before the next test starts.
    await new Promise((r) => setTimeout(r, 20))
    server.boards.clear()
    store.clear()
    resetPresence()
  })

  afterAll(async () => {
    await server.io.close()
  })

  /** A connected client that hasn't joined a board (to this server, or another one by url). */
  function client(to = url): Client {
    const c: Client = connect(to, { transports: ['websocket'], forceNew: true })
    clients.push(c)
    return c
  }

  /** Connects a client and joins a board; resolves once the board's state has arrived. */
  async function join(boardId = 'boardAAAA01', userId = 'alice', extra: { name?: string; color?: string; url?: string } = {}) {
    const c = client(extra.url)
    const state = next(c, 'board:state')
    // Listen before joining: the presence list follows the board state immediately.
    const presence = next(c, 'presence:update')
    c.emit('board:join', { boardId, userId, name: extra.name ?? userId, color: extra.color })
    const received = await state
    if (received === TIMEOUT) throw new Error('board:state never arrived')
    return { client: c, state: received, presence }
  }

  return { client, join, server, store, url: () => url }
}

/** Resolves with the next `event` this client receives, or TIMEOUT. */
export function next<E extends keyof ServerToClientEvents>(client: Client, event: E, ms = 1000): Promise<Payload<E> | typeof TIMEOUT> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      client.off(event, handler as never)
      resolve(TIMEOUT)
    }, ms)
    const handler = (payload: Payload<E>) => {
      clearTimeout(timer)
      resolve(payload)
    }
    client.once(event, handler as never)
  })
}

/**
 * Resolves once this client receives a presence list that passes `check`
 * (earlier updates still in flight are skipped), or TIMEOUT.
 */
export function presenceUntil(
  client: Client,
  check: (ids: string[]) => boolean,
  ms = 1000,
): Promise<Parameters<ServerToClientEvents['presence:update']>[0]['users'] | typeof TIMEOUT> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      client.off('presence:update', handler)
      resolve(TIMEOUT)
    }, ms)
    const handler: ServerToClientEvents['presence:update'] = ({ users }) => {
      if (!check(users.map((u) => u.id))) return
      clearTimeout(timer)
      client.off('presence:update', handler)
      resolve(users)
    }
    client.on('presence:update', handler)
  })
}
