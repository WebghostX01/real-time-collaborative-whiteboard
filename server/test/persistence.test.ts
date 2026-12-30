// Saving boards: they survive restarts, saves happen in the background, and
// every tab is told exactly when its changes are safe.

import type { AddressInfo } from 'node:net'
import { io as connect } from 'socket.io-client'
import { afterEach, describe, expect, it } from 'vitest'
import type { Shape } from '../../shared/types.ts'
import { createInkroomServer, type ServerOptions } from '../src/index.ts'
import { resetPresence } from '../src/presence.ts'
import { MemoryStore } from '../src/storage/memoryStore.ts'
import type { StoredBoard } from '../src/storage/types.ts'
import { next, QUIET_MS, TIMEOUT, type Client } from './helpers.ts'

const BOARD = 'boardSAVE001'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const running: { shutdown: () => Promise<void> }[] = []
const clients: Client[] = []
afterEach(async () => {
  for (const c of clients) c.close()
  clients.length = 0
  await Promise.all(running.map((s) => s.shutdown().catch(() => {})))
  running.length = 0
  resetPresence()
})

/** Starts a server on a random port. */
async function start(store: MemoryStore | StoreLike, options: ServerOptions = {}) {
  const server = createInkroomServer({ store, ...options })
  await new Promise<void>((resolve) => server.httpServer.listen(0, resolve))
  running.push(server)
  const url = `http://localhost:${(server.httpServer.address() as AddressInfo).port}`
  return { server, url }
}
type StoreLike = NonNullable<ServerOptions['store']>

/** Joins a board and waits for its state. */
async function join(url: string, userId = 'alice', boardId = BOARD) {
  const c: Client = connect(url, { transports: ['websocket'], forceNew: true })
  clients.push(c)
  const state = next(c, 'board:state')
  c.emit('board:join', { boardId, userId, name: userId })
  const received = await state
  if (received === TIMEOUT) throw new Error('board:state never arrived')
  return { client: c, shapes: received.shapes }
}

function rect(id: string, extra: Partial<Shape> = {}): Shape {
  return { id, type: 'rect', x: 0, y: 0, width: 10, height: 10, color: '#000', strokeWidth: 2, updatedAt: Date.now(), updatedBy: 'x', ...extra } as Shape
}

/** What the store holds for a board right now (without counting as a load). */
async function stored(store: MemoryStore, id = BOARD) {
  const board = await store.load(id)
  store.loads.delete(id)
  return board
}

describe('surviving a restart', () => {
  it('keeps a board when the server restarts', async () => {
    const store = new MemoryStore()
    const first = await start(store)
    const a = await join(first.url)
    a.client.emit('shape:add', { shape: rect('s1') })
    a.client.emit('shape:add', { shape: rect('s2') })
    await sleep(50)
    await first.server.shutdown()

    const second = await start(store)
    const back = await join(second.url, 'bob')
    expect(back.shapes.map((s) => s.id)).toEqual(['s1', 's2'])
  })

  it('saves changes made just before shutting down, even with a long save delay', async () => {
    const store = new MemoryStore()
    const first = await start(store, { saveDelayMs: 60_000, maxSaveWaitMs: 60_000 })
    const a = await join(first.url)
    const b = await join(first.url, 'bob')
    const seen = next(b.client, 'shape:add')
    a.client.emit('shape:add', { shape: rect('last-second') })
    await seen // the server has it
    await first.server.shutdown()

    expect((await stored(store))?.shapes.map((s) => s.id)).toEqual(['last-second'])
  })
})

describe('saving in the background', () => {
  it('waits for a quiet moment, then saves', async () => {
    const store = new MemoryStore()
    const { url } = await start(store, { saveDelayMs: 100 })
    const a = await join(url)
    a.client.emit('shape:add', { shape: rect('s1') })
    await sleep(40)
    expect(await stored(store)).toBeNull() // not yet: still within the quiet period
    await sleep(200)
    expect((await stored(store))?.shapes).toHaveLength(1)
  })

  it('still saves regularly while people keep drawing', async () => {
    const store = new MemoryStore()
    const { url } = await start(store, { saveDelayMs: 150, maxSaveWaitMs: 250 })
    const a = await join(url)
    // A change every 50 ms: never quiet for 150 ms, so the quiet-period save
    // never fires. A save must still happen, thanks to the maximum wait.
    let savedWhileDrawing = false
    const startedAt = Date.now()
    for (let i = 0; Date.now() - startedAt < 600; i++) {
      a.client.emit('shape:add', { shape: rect(`s${i}`) })
      await sleep(50)
      if ((await stored(store))?.shapes.length) savedWhileDrawing = true
    }
    expect(savedWhileDrawing).toBe(true)
  })

  it('saves and drops a board from memory once the last person leaves', async () => {
    const store = new MemoryStore()
    const { server, url } = await start(store, { saveDelayMs: 60_000 })
    const a = await join(url)
    a.client.emit('shape:add', { shape: rect('s1') })
    await sleep(50)
    expect(server.boards.openCount).toBe(1)

    a.client.close()
    await sleep(100)
    expect(server.boards.openCount).toBe(0)
    expect((await stored(store))?.shapes).toHaveLength(1)
  })

  it('keeps a board in memory while someone is still on it', async () => {
    const store = new MemoryStore()
    const { server, url } = await start(store)
    const a = await join(url)
    await join(url, 'bob')
    a.client.close()
    await sleep(100)
    expect(server.boards.openCount).toBe(1)
  })

  it('loads a board only once, even when two people join at the same moment', async () => {
    const store = new MemoryStore()
    await store.save({ id: BOARD, title: 'Old', shapes: [rect('s1')], createdAt: 1, updatedAt: 1 })
    const { url } = await start(store)
    const [a, b] = await Promise.all([join(url, 'alice'), join(url, 'bob')])
    expect(a.shapes).toHaveLength(1)
    expect(b.shapes).toHaveLength(1)
    expect(store.loads.get(BOARD)).toBe(1)
  })

  it('tries again when the database fails, without losing the change', async () => {
    class FlakyStore extends MemoryStore {
      failures = 1
      override async save(board: StoredBoard) {
        if (this.failures-- > 0) throw new Error('database unreachable')
        return super.save(board)
      }
    }
    const store = new FlakyStore()
    const { url } = await start(store, { saveDelayMs: 20, retryMs: 50 })
    const a = await join(url)
    const saved = next(a.client, 'board:saved', 2000)
    a.client.emit('shape:add', { shape: rect('s1') })
    expect(await saved).toEqual({ through: 1 }) // only after the retry succeeded
    expect((await stored(store))?.shapes).toHaveLength(1)
  })
})

describe('telling tabs what is saved', () => {
  it('says "saved" only once the change is really in the store', async () => {
    const store = new MemoryStore()
    const { url } = await start(store, { saveDelayMs: 80 })
    const a = await join(url)
    const early = next(a.client, 'board:saved', 40)
    a.client.emit('shape:add', { shape: rect('s1') })
    expect(await early).toBe(TIMEOUT) // nothing yet: the save hasn't happened

    const saved = await next(a.client, 'board:saved')
    expect(saved).toEqual({ through: 1 })
    expect((await stored(store))?.shapes).toHaveLength(1)
  })

  it('counts every change, so a tab knows when ALL of its changes are saved', async () => {
    const store = new MemoryStore()
    const { url } = await start(store, { saveDelayMs: 50 })
    const a = await join(url)
    a.client.emit('shape:add', { shape: rect('s1') })
    a.client.emit('shape:update', { id: 's1', changes: { x: 5 }, updatedAt: Date.now() + 1, updatedBy: 'alice' })
    a.client.emit('shape:add', { shape: rect('s2') })
    let last = await next(a.client, 'board:saved')
    while (last !== TIMEOUT && last.through < 3) last = await next(a.client, 'board:saved')
    expect(last).toEqual({ through: 3 })
  })

  it('confirms at once when a change needed no saving', async () => {
    const store = new MemoryStore()
    const { url } = await start(store, { saveDelayMs: 30 })
    const a = await join(url)
    const shape = rect('s1')
    a.client.emit('shape:add', { shape })
    await next(a.client, 'board:saved')

    const quick = next(a.client, 'board:saved', 25) // faster than any save could be
    a.client.emit('shape:add', { shape }) // a duplicate: nothing to save
    expect(await quick).toEqual({ through: 2 })
  })

  it('tells other people on the board when their changes are saved too', async () => {
    const store = new MemoryStore()
    const { url } = await start(store, { saveDelayMs: 30 })
    const a = await join(url)
    const b = await join(url, 'bob')
    const toB = next(b.client, 'board:saved')
    a.client.emit('shape:add', { shape: rect('s1') })
    expect(await toB).toEqual({ through: 0 }) // Bob sent nothing; all of it (none) is saved
  })
})

describe('board size', () => {
  it('refuses changes that would make the board too big, and resyncs the sender', async () => {
    const store = new MemoryStore()
    const { url } = await start(store, { maxBoardBytes: 600 })
    const a = await join(url)
    const b = await join(url, 'bob')
    // Each rect is ~150 characters of JSON: the fifth goes over 600.
    for (let i = 0; i < 4; i++) a.client.emit('shape:add', { shape: rect(`s${i}`) })
    for (let i = 0; i < 4; i++) await next(b.client, 'shape:add')

    const leak = next(b.client, 'shape:add', QUIET_MS)
    const resync = next(a.client, 'board:state')
    a.client.emit('shape:add', { shape: rect('one-too-many') })
    expect(await leak).toBe(TIMEOUT)
    const state = await resync
    expect(state !== TIMEOUT && state.shapes).toHaveLength(4)

    // Shrinking is always allowed.
    const del = next(b.client, 'shape:delete')
    a.client.emit('shape:delete', { id: 's0' })
    expect(await del).toEqual({ id: 's0' })
  })
})
