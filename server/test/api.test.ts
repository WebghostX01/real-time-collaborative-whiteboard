// The REST API: creating, describing and renaming boards.

import { describe, expect, it } from 'vitest'
import type { BoardSummary } from '../../shared/boardMeta.ts'
import type { Shape } from '../../shared/types.ts'
import { isBoardId } from '../../shared/validate.ts'
import { next, useTestServer } from './helpers.ts'

const { join, server, store, url } = useTestServer({ apiRateLimit: { max: 1000, windowMs: 60_000 } })

const api = (path: string, init: RequestInit = {}) =>
  fetch(`${url()}/api/boards${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...init.headers } })

const create = async (body: unknown = {}) => (await (await api('', { method: 'POST', body: JSON.stringify(body) })).json()) as BoardSummary

const rect = (id: string): Shape =>
  ({ id, type: 'rect', x: 0, y: 0, width: 10, height: 10, color: '#000', strokeWidth: 2, updatedAt: Date.now(), updatedBy: 'x' }) as Shape

describe('POST /api/boards', () => {
  it('creates an empty, untitled board with a fresh id', async () => {
    const res = await api('', { method: 'POST', body: '{}' })
    expect(res.status).toBe(201)
    const board = (await res.json()) as BoardSummary
    expect(isBoardId(board.id)).toBe(true)
    expect(board).toMatchObject({ title: 'Untitled board', shapeCount: 0 })
    expect(await store.load(board.id)).not.toBeNull() // saved straight away
  })

  it('takes a title, tidied up', async () => {
    expect((await create({ title: '  Sprint   planning \n' })).title).toBe('Sprint planning')
  })

  it('refuses an empty or too-long title', async () => {
    expect((await api('', { method: 'POST', body: JSON.stringify({ title: '   ' }) })).status).toBe(400)
    expect((await api('', { method: 'POST', body: JSON.stringify({ title: 'x'.repeat(61) }) })).status).toBe(400)
  })

  it('gives every board a different id', async () => {
    const ids = new Set(await Promise.all(Array.from({ length: 20 }, async () => (await create()).id)))
    expect(ids.size).toBe(20)
  })
})

describe('GET /api/boards/:id', () => {
  it('describes a board', async () => {
    const { id } = await create({ title: 'Ideas' })
    const res = await api(`/${id}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id, title: 'Ideas', shapeCount: 0 })
  })

  it("counts shapes that are on an open board but not saved yet", async () => {
    const { id } = await create()
    const a = await join(id)
    a.client.emit('shape:add', { shape: rect('s1') })
    await new Promise((r) => setTimeout(r, 50))
    expect(((await (await api(`/${id}`)).json()) as BoardSummary).shapeCount).toBe(1)
  })

  it('says 404 for a board that does not exist, and 400 for a malformed id', async () => {
    expect((await api('/boardNOPE0001')).status).toBe(404)
    expect((await api('/no')).status).toBe(400)
  })
})

describe('PATCH /api/boards/:id', () => {
  it('renames a board, and everyone with it open sees the new title at once', async () => {
    const { id } = await create()
    const a = await join(id)
    const toA = next(a.client, 'board:title')

    const res = await api(`/${id}`, { method: 'PATCH', body: JSON.stringify({ title: 'Roadmap' }) })

    expect(res.status).toBe(200)
    expect(await toA).toEqual({ title: 'Roadmap' })
    expect(((await res.json()) as BoardSummary).title).toBe('Roadmap')
  })

  it('renames a board nobody has open, straight in the store', async () => {
    const { id } = await create()
    await api(`/${id}`, { method: 'PATCH', body: JSON.stringify({ title: 'Archive' }) })
    expect((await store.load(id))?.title).toBe('Archive')
    expect(server.boards.openCount).toBe(0) // renaming didn't keep it in memory
  })

  it('keeps the new title through a save, and gives it to people who join later', async () => {
    const { id } = await create()
    const a = await join(id)
    await api(`/${id}`, { method: 'PATCH', body: JSON.stringify({ title: 'Kept' }) })
    a.client.close()
    await new Promise((r) => setTimeout(r, 100)) // last one out: saved and released
    expect((await store.load(id))?.title).toBe('Kept')

    const b = await join(id, 'bob')
    expect(b.state.title).toBe('Kept')
  })

  it('renames a board that is open but has never been saved', async () => {
    const a = await join('boardFRESH001')
    const toA = next(a.client, 'board:title')
    const res = await api('/boardFRESH001', { method: 'PATCH', body: JSON.stringify({ title: 'Fresh' }) })
    expect(res.status).toBe(200)
    expect(await toA).toEqual({ title: 'Fresh' })
  })

  it('refuses a bad title, a missing board and a malformed id', async () => {
    const { id } = await create()
    expect((await api(`/${id}`, { method: 'PATCH', body: JSON.stringify({ title: '' }) })).status).toBe(400)
    expect((await api(`/${id}`, { method: 'PATCH', body: JSON.stringify({}) })).status).toBe(400)
    expect((await api('/boardNOPE0002', { method: 'PATCH', body: JSON.stringify({ title: 'X' }) })).status).toBe(404)
    expect((await api('/bad', { method: 'PATCH', body: JSON.stringify({ title: 'X' }) })).status).toBe(400)
  })
})

describe('protection', () => {
  it('answers broken JSON and oversized bodies with a clear JSON error', async () => {
    const broken = await api('', { method: 'POST', body: '{nope' })
    expect(broken.status).toBe(400)
    expect(await broken.json()).toHaveProperty('error')

    const huge = await api('', { method: 'POST', body: JSON.stringify({ title: 'x'.repeat(5000) }) })
    expect(huge.status).toBe(413)
  })

  it('lets the app (on another address) call the API: CORS', async () => {
    const res = await fetch(`${url()}/api/boards`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'PATCH' },
    })
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5173')
    expect(res.headers.get('access-control-allow-methods')).toContain('PATCH')
  })

  it('new joiners get the title along with the board', async () => {
    const { id } = await create({ title: 'Hello' })
    const a = await join(id)
    expect(a.state.title).toBe('Hello')
  })
})

describe('rate limiting', () => {
  const limited = useTestServer({ apiRateLimit: { max: 3, windowMs: 60_000 } })

  it('says 429 after too many requests, with when to try again', async () => {
    const call = () => fetch(`${limited.url()}/api/boards/boardNOPE0003`)
    for (let i = 0; i < 3; i++) expect((await call()).status).toBe(404)
    const blocked = await call()
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)
  })
})

