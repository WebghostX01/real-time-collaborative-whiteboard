// MongoStore against a REAL MongoDB: mongodb-memory-server starts a
// throwaway database for these tests, so no Atlas account or network is needed.

import type { AddressInfo } from 'node:net'
import { MongoClient } from 'mongodb'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { io as connect } from 'socket.io-client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Shape } from '../../shared/types.ts'
import { createInkroomServer } from '../src/index.ts'
import { resetPresence } from '../src/presence.ts'
import { MongoStore } from '../src/storage/mongoStore.ts'
import { next, TIMEOUT, type Client } from './helpers.ts'

let mongo: MongoMemoryServer
let uri = ''

// The first run downloads the MongoDB binary once, so allow plenty of time.
beforeAll(async () => {
  mongo = await MongoMemoryServer.create()
  uri = mongo.getUri()
}, 180_000)

afterAll(async () => {
  await mongo?.stop()
})

const rect = (id: string): Shape =>
  ({ id, type: 'rect', x: 1, y: 2, width: 10, height: 10, color: '#000', strokeWidth: 2, updatedAt: 5, updatedBy: 'u' }) as Shape

describe('MongoStore', () => {
  it('saves a board and loads it back exactly', async () => {
    const store = await MongoStore.connect(uri, 'test-roundtrip')
    const board = { id: 'boardMONGO01', title: 'Roadmap', shapes: [rect('s1'), rect('s2')], createdAt: 1000, updatedAt: 2000 }
    await store.save(board)
    expect(await store.load('boardMONGO01')).toEqual(board)
    await store.close()
  })

  it('returns null for a board that was never saved', async () => {
    const store = await MongoStore.connect(uri, 'test-missing')
    expect(await store.load('boardNOTHERE')).toBeNull()
    await store.close()
  })

  it('replaces the saved board on every save, instead of adding copies', async () => {
    const store = await MongoStore.connect(uri, 'test-replace')
    await store.save({ id: 'boardMONGO02', title: 'A', shapes: [rect('s1')], createdAt: 1, updatedAt: 1 })
    await store.save({ id: 'boardMONGO02', title: 'B', shapes: [], createdAt: 1, updatedAt: 2 })
    const raw = new MongoClient(uri)
    expect(await raw.db('test-replace').collection('boards').countDocuments()).toBe(1)
    await raw.close()
    expect(await store.load('boardMONGO02')).toMatchObject({ title: 'B', shapes: [] })
    await store.close()
  })

  it('drops broken shapes found in the database instead of breaking the board', async () => {
    const raw = new MongoClient(uri)
    await raw
      .db('test-broken')
      .collection<{ _id: string }>('boards')
      .insertOne({ _id: 'boardMONGO03', title: 'X', shapes: [rect('ok'), { id: 'bad', type: 'star' }], createdAt: new Date(), updatedAt: new Date() } as never)
    await raw.close()

    const store = await MongoStore.connect(uri, 'test-broken')
    expect((await store.load('boardMONGO03'))?.shapes.map((s) => s.id)).toEqual(['ok'])
    await store.close()
  })

  it('fails at startup, not on the first save, when the database is unreachable', async () => {
    await expect(MongoStore.connect('mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=500', 'x')).rejects.toThrow()
  }, 20_000)
})

describe('a full restart on MongoDB', () => {
  it('brings a board back after the server restarts', async () => {
    const start = async () => {
      const server = createInkroomServer({ store: await MongoStore.connect(uri, 'test-restart') })
      await new Promise<void>((resolve) => server.httpServer.listen(0, resolve))
      return { server, url: `http://localhost:${(server.httpServer.address() as AddressInfo).port}` }
    }
    const joinBoard = async (url: string) => {
      const c: Client = connect(url, { transports: ['websocket'], forceNew: true })
      const state = next(c, 'board:state')
      c.emit('board:join', { boardId: 'boardMONGO04', userId: 'alice', name: 'Alice' })
      const s = await state
      if (s === TIMEOUT) throw new Error('no board:state')
      return { c, shapes: s.shapes }
    }

    const first = await start()
    const a = await joinBoard(first.url)
    a.c.emit('shape:add', { shape: { ...rect('kept'), updatedAt: Date.now() } })
    await new Promise((r) => setTimeout(r, 50))
    await first.server.shutdown()
    a.c.close()
    resetPresence()

    const second = await start()
    const b = await joinBoard(second.url)
    expect(b.shapes.map((s) => s.id)).toEqual(['kept'])
    b.c.close()
    await second.server.shutdown()
  })
})
