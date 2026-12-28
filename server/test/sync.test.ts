// Integration tests: the real server on a random port, real Socket.IO clients.
// Nothing is mocked, so these prove the actual sync behaviour end to end.

import type { AddressInfo } from 'node:net'
import { io as connect, type Socket } from 'socket.io-client'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/events.ts'
import { LIMITS } from '../../shared/limits.ts'
import type { Shape } from '../../shared/types.ts'
import { config } from '../src/config.ts'
import { createInkroomServer } from '../src/index.ts'
import { resetBoards } from '../src/store.ts'

type Client = Socket<ServerToClientEvents, ClientToServerEvents>
type Payload<E extends keyof ServerToClientEvents> = Parameters<ServerToClientEvents[E]>[0]

const TIMEOUT = Symbol('timeout')
/** How long to wait before deciding an event is NOT coming. */
const QUIET_MS = 200

const server = createInkroomServer()
let url = ''
const clients: Client[] = []

beforeAll(async () => {
  await new Promise<void>((resolve) => server.httpServer.listen(0, resolve))
  url = `http://localhost:${(server.httpServer.address() as AddressInfo).port}`
})

afterEach(() => {
  for (const c of clients) c.close()
  clients.length = 0
  resetBoards()
})

afterAll(async () => {
  await server.io.close()
})

/** Resolves with the next `event` this client receives, or TIMEOUT. */
function next<E extends keyof ServerToClientEvents>(client: Client, event: E, ms = 1000): Promise<Payload<E> | typeof TIMEOUT> {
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

/** Connects a client and joins a board; resolves once the board's state has arrived. */
async function join(boardId = 'boardAAAA01', userId = 'alice') {
  const client: Client = connect(url, { transports: ['websocket'], forceNew: true })
  clients.push(client)
  const state = next(client, 'board:state')
  client.emit('board:join', { boardId, userId }) // buffered until connected
  const received = await state
  if (received === TIMEOUT) throw new Error('board:state never arrived')
  return { client, state: received }
}

function rect(id: string, overrides: Partial<Shape> = {}): Shape {
  return { id, type: 'rect', x: 0, y: 0, width: 10, height: 10, color: '#000', strokeWidth: 2, updatedAt: Date.now(), updatedBy: 'x', ...overrides } as Shape
}

describe('syncing within a board', () => {
  it('sends a new shape to everyone else in the room, but not back to the sender', async () => {
    const a = await join()
    const b = await join(undefined, 'bob')
    const toB = next(b.client, 'shape:add')
    const echo = next(a.client, 'shape:add', QUIET_MS)

    a.client.emit('shape:add', { shape: rect('s1') })

    expect(await toB).toMatchObject({ shape: { id: 's1' } })
    expect(await echo).toBe(TIMEOUT)
  })

  it('relays updates, deletes and clears', async () => {
    const a = await join()
    const b = await join(undefined, 'bob')
    a.client.emit('shape:add', { shape: rect('s1') })
    await next(b.client, 'shape:add')

    const update = next(b.client, 'shape:update')
    a.client.emit('shape:update', { id: 's1', changes: { x: 42 }, updatedAt: Date.now() + 1, updatedBy: 'alice' })
    expect(await update).toMatchObject({ id: 's1', changes: { x: 42 } })

    const del = next(b.client, 'shape:delete')
    a.client.emit('shape:delete', { id: 's1' })
    expect(await del).toEqual({ id: 's1' })

    a.client.emit('shape:add', { shape: rect('s2') })
    await next(b.client, 'shape:add')
    const clear = next(b.client, 'board:clear')
    a.client.emit('board:clear')
    expect(await clear).not.toBe(TIMEOUT)
  })

  it('keeps different boards completely separate', async () => {
    const a = await join('boardAAAA01')
    const other = await join('boardBBBB02', 'carol')
    const leak = next(other.client, 'shape:add', QUIET_MS)

    a.client.emit('shape:add', { shape: rect('s1') })

    expect(await leak).toBe(TIMEOUT)
  })

  it('gives a late joiner the whole board, plus the server clock', async () => {
    const a = await join()
    const b = await join(undefined, 'bob')
    a.client.emit('shape:add', { shape: rect('s1') })
    await next(b.client, 'shape:add')

    const late = await join(undefined, 'dave')

    expect(late.state.shapes.map((s) => s.id)).toEqual(['s1'])
    expect(Math.abs(late.state.serverTime - Date.now())).toBeLessThan(1000)
  })
})

describe('resolving clashes', () => {
  it('ignores an update older than what the server already has', async () => {
    const a = await join()
    const b = await join(undefined, 'bob')
    const t = Date.now()
    a.client.emit('shape:add', { shape: rect('s1', { updatedAt: t }) })
    await next(b.client, 'shape:add')

    a.client.emit('shape:update', { id: 's1', changes: { x: 100 }, updatedAt: t + 50, updatedBy: 'alice' })
    await next(b.client, 'shape:update')
    const stale = next(a.client, 'shape:update', QUIET_MS)
    b.client.emit('shape:update', { id: 's1', changes: { x: 5 }, updatedAt: t + 10, updatedBy: 'bob' })

    expect(await stale).toBe(TIMEOUT) // not relayed
    const late = await join(undefined, 'dave')
    expect(late.state.shapes[0].x).toBe(100)
  })

  it('settles an exact timestamp tie the same way every time (higher user id wins)', async () => {
    const ann = await join(undefined, 'ann')
    const bob = await join(undefined, 'bob')
    const t = Date.now()
    ann.client.emit('shape:add', { shape: rect('s1', { updatedAt: t }) })
    await next(bob.client, 'shape:add')

    // Bob's update arrives first, then Ann's with the very same timestamp.
    bob.client.emit('shape:update', { id: 's1', changes: { x: 2 }, updatedAt: t + 10, updatedBy: 'bob' })
    await next(ann.client, 'shape:update')
    ann.client.emit('shape:update', { id: 's1', changes: { x: 1 }, updatedAt: t + 10, updatedBy: 'ann' })
    await new Promise((r) => setTimeout(r, QUIET_MS))

    const late = await join(undefined, 'dave')
    expect(late.state.shapes[0]).toMatchObject({ x: 2, updatedBy: 'bob' })
  })

  it('stamps updatedBy from the connection, so nobody can pose as another user', async () => {
    const a = await join(undefined, 'alice')
    const b = await join(undefined, 'bob')
    const received = next(b.client, 'shape:add')

    a.client.emit('shape:add', { shape: rect('s1', { updatedBy: 'zzz-impostor' }) })

    expect(await received).toMatchObject({ shape: { updatedBy: 'alice' } })
  })
})

describe('never trusting a payload', () => {
  it('drops malformed shapes and updates that would break a shape', async () => {
    const a = await join()
    const b = await join(undefined, 'bob')
    a.client.emit('shape:add', { shape: rect('s1') })
    await next(b.client, 'shape:add')

    const anyUpdate = next(b.client, 'shape:update', QUIET_MS)
    const anyAdd = next(b.client, 'shape:add', QUIET_MS)
    a.client.emit('shape:add', { shape: { id: 'bad', type: 'star' } as unknown as Shape })
    a.client.emit('shape:update', { id: 's1', changes: { width: -5 }, updatedAt: Date.now() + 1, updatedBy: 'alice' })
    a.client.emit('shape:update', { id: 's1', changes: { type: 'text' } as never, updatedAt: Date.now() + 1, updatedBy: 'alice' })

    expect(await anyAdd).toBe(TIMEOUT)
    expect(await anyUpdate).toBe(TIMEOUT)
  })

  it('ignores changes from a connection that never joined a board', async () => {
    const a = await join()
    const stranger: Client = connect(url, { transports: ['websocket'], forceNew: true })
    clients.push(stranger)
    const leak = next(a.client, 'shape:add', QUIET_MS)

    stranger.emit('shape:add', { shape: rect('s1') })

    expect(await leak).toBe(TIMEOUT)
  })

  it('refuses a malformed board id', async () => {
    const client: Client = connect(url, { transports: ['websocket'], forceNew: true })
    clients.push(client)
    const state = next(client, 'board:state', QUIET_MS)
    client.emit('board:join', { boardId: '../../etc', userId: 'eve' })
    expect(await state).toBe(TIMEOUT)
  })

  it('refuses timestamps far in the future, and puts the sender back in sync', async () => {
    const a = await join()
    const b = await join(undefined, 'bob')
    const leak = next(b.client, 'shape:add', QUIET_MS)
    const resync = next(a.client, 'board:state')

    a.client.emit('shape:add', { shape: rect('s1', { updatedAt: Date.now() + 60_000 }) })

    expect(await leak).toBe(TIMEOUT)
    expect(await resync).toMatchObject({ shapes: [] })
  })

  it('refuses pen strokes over the point limit', async () => {
    const a = await join()
    const b = await join(undefined, 'bob')
    const leak = next(b.client, 'shape:add', QUIET_MS)
    const points = Array.from({ length: LIMITS.maxPenPoints + 1 }, (_, i): [number, number] => [i % 100, 0])

    a.client.emit('shape:add', { shape: { ...rect('p1'), type: 'pen', points } as unknown as Shape })

    expect(await leak).toBe(TIMEOUT)
  })

  it('refuses shapes on a full board, and puts the sender back in sync', async () => {
    const original = config.maxShapesPerBoard
    config.maxShapesPerBoard = 2
    try {
      const a = await join()
      const b = await join(undefined, 'bob')
      a.client.emit('shape:add', { shape: rect('s1') })
      a.client.emit('shape:add', { shape: rect('s2') })
      await next(b.client, 'shape:add')
      await next(b.client, 'shape:add')

      const leak = next(b.client, 'shape:add', QUIET_MS)
      const resync = next(a.client, 'board:state')
      a.client.emit('shape:add', { shape: rect('s3') })

      expect(await leak).toBe(TIMEOUT)
      const state = await resync
      expect(state !== TIMEOUT && state.shapes.map((s) => s.id)).toEqual(['s1', 's2'])
    } finally {
      config.maxShapesPerBoard = original
    }
  })
})
