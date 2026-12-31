// Integration tests for presence: who's on a board, their names and colours.

import { describe, expect, it } from 'vitest'
import type { PresencePayload } from '../../shared/events.ts'
import { LIMITS } from '../../shared/limits.ts'
import { PRESENCE_COLORS } from '../../shared/presence.ts'
import { next, presenceUntil, QUIET_MS, TIMEOUT, useTestServer } from './helpers.ts'

const { client, join } = useTestServer()

/**
 * Alice and Bob on the same board, once each has seen the other arrive, so no
 * presence update from the joins is still in flight when a test starts.
 */
async function aliceAndBob(boardId = 'boardAAAA01') {
  const a = await join(boardId, 'alice')
  await a.presence
  const aSeesBob = presenceUntil(a.client, (ids) => ids.includes('bob'))
  const b = await join(boardId, 'bob')
  await b.presence
  await aSeesBob
  return { a, b }
}

const isOnly = (id: string) => (ids: string[]) => ids.length === 1 && ids[0] === id

/** The list from a presence update, or a failure if it never came. */
function users(payload: PresencePayload | typeof TIMEOUT) {
  if (payload === TIMEOUT) throw new Error('presence:update never arrived')
  return payload.users
}

describe('who is on a board', () => {
  it('tells a joiner who is there, including themselves, with a colour', async () => {
    const a = await join(undefined, 'alice', { name: 'Alice' })

    const list = users(await a.presence)

    expect(list).toEqual([{ id: 'alice', name: 'Alice', color: expect.any(String) }])
    expect(PRESENCE_COLORS).toContain(list[0].color)
  })

  it('tells everyone when someone joins, in join order, with different colours', async () => {
    const a = await join(undefined, 'alice')
    await a.presence
    const toA = next(a.client, 'presence:update')

    const b = await join(undefined, 'bob')

    const seenByA = users(await toA)
    const seenByB = users(await b.presence)
    expect(seenByA.map((u) => u.id)).toEqual(['alice', 'bob'])
    expect(seenByB).toEqual(seenByA)
    expect(seenByA[0].color).not.toBe(seenByA[1].color)
  })

  it('tells the others when someone leaves', async () => {
    const { a, b } = await aliceAndBob()
    const toA = presenceUntil(a.client, isOnly('alice'))

    b.client.close()

    expect(await toA).not.toBe(TIMEOUT)
  })

  it('keeps presence separate per board', async () => {
    const a = await join('boardAAAA01', 'alice')
    await a.presence
    const leak = next(a.client, 'presence:update', QUIET_MS)

    const other = await join('boardBBBB02', 'carol')

    expect(await leak).toBe(TIMEOUT)
    expect(users(await other.presence).map((u) => u.id)).toEqual(['carol'])
  })

  it('updates the old board when a connection switches boards', async () => {
    const { a, b } = await aliceAndBob()
    const toA = presenceUntil(a.client, isOnly('alice'))

    b.client.emit('board:join', { boardId: 'boardBBBB02', userId: 'bob', name: 'bob' })

    expect(await toA).not.toBe(TIMEOUT)
  })

  it('lists a user once while a reconnect briefly gives them two connections', async () => {
    const first = await join(undefined, 'alice')
    await first.presence
    const second = await join(undefined, 'alice')
    expect(users(await second.presence).map((u) => u.id)).toEqual(['alice'])

    // The old connection closing must not remove them.
    const watcher = await join(undefined, 'bob')
    await watcher.presence
    const update = next(watcher.client, 'presence:update')
    first.client.close()
    expect(users(await update).map((u) => u.id)).toEqual(['alice', 'bob'])
  })
})

describe('colours', () => {
  it('keeps a returning user their colour when nobody else has it', async () => {
    const a = await join(undefined, 'alice', { color: PRESENCE_COLORS[5] })
    expect(users(await a.presence)[0].color).toBe(PRESENCE_COLORS[5])
  })

  it('gives a different colour when the preferred one is taken', async () => {
    const a = await join(undefined, 'alice', { color: PRESENCE_COLORS[2] })
    await a.presence
    const b = await join(undefined, 'bob', { color: PRESENCE_COLORS[2] })

    const bob = users(await b.presence).find((u) => u.id === 'bob')
    expect(bob?.color).not.toBe(PRESENCE_COLORS[2])
  })

  it('ignores a colour that is not in the palette', async () => {
    const a = await join(undefined, 'alice', { color: 'url(javascript:alert(1))' })
    expect(PRESENCE_COLORS).toContain(users(await a.presence)[0].color)
  })
})

describe('names', () => {
  it('sends a rename to everyone, tidied up', async () => {
    const { a, b } = await aliceAndBob()
    const toB = next(b.client, 'presence:update')

    a.client.emit('user:update', { name: '   Ada \n  Lovelace  ' })

    expect(users(await toB).find((u) => u.id === 'alice')?.name).toBe('Ada Lovelace')
  })

  it('ignores empty, too-long and non-text names', async () => {
    const { a, b } = await aliceAndBob()
    const toB = next(b.client, 'presence:update', QUIET_MS)

    a.client.emit('user:update', { name: '    ' })
    a.client.emit('user:update', { name: 'x'.repeat(100) })
    a.client.emit('user:update', { name: 42 as unknown as string })

    expect(await toB).toBe(TIMEOUT)
  })

  it('refuses to let anyone join without a usable name', async () => {
    const c = client()
    const state = next(c, 'board:state', QUIET_MS)
    c.emit('board:join', { boardId: 'boardAAAA01', userId: 'eve', name: '' })
    expect(await state).toBe(TIMEOUT)
  })
})

describe('live activity', () => {
  const rect = (id: string) =>
    ({ id, type: 'rect', x: 0, y: 0, width: 10, height: 10, color: '#000', strokeWidth: 2, updatedAt: Date.now(), updatedBy: 'zzz-impostor' }) as const

  it('passes cursors on, stamped with the sender, to everyone else on the board only', async () => {
    const { a, b } = await aliceAndBob()
    const other = await join('boardBBBB02', 'carol')
    const toB = next(b.client, 'cursor:move')
    const echo = next(a.client, 'cursor:move', QUIET_MS)
    const leak = next(other.client, 'cursor:move', QUIET_MS)

    a.client.emit('cursor:move', { point: [120.5, 80] })

    expect(await toB).toEqual({ userId: 'alice', point: [120.5, 80] })
    expect(await echo).toBe(TIMEOUT)
    expect(await leak).toBe(TIMEOUT)
  })

  it('passes on "left the board" as a null cursor', async () => {
    const { a, b } = await aliceAndBob()
    const toB = next(b.client, 'cursor:move')
    a.client.emit('cursor:move', { point: null })
    expect(await toB).toEqual({ userId: 'alice', point: null })
  })

  it('drops malformed cursor positions', async () => {
    const { a, b } = await aliceAndBob()
    const toB = next(b.client, 'cursor:move', QUIET_MS)

    a.client.emit('cursor:move', { point: [1, 2, 3] as unknown as [number, number] })
    a.client.emit('cursor:move', { point: [1e12, 0] })
    a.client.emit('cursor:move', { point: ['1', 2] as unknown as [number, number] })

    expect(await toB).toBe(TIMEOUT)
  })

  it("caps cursor floods, but the burst's final position always arrives", async () => {
    // Over a real network, positions sent 50 ms apart can arrive bunched up;
    // the last one is where the cursor stopped, so it must never be dropped.
    const { a, b } = await aliceAndBob()
    const received: Array<[number, number] | null> = []
    b.client.on('cursor:move', ({ point }) => received.push(point))

    for (let i = 0; i < 10; i++) a.client.emit('cursor:move', { point: [i, i] })
    await new Promise((r) => setTimeout(r, 400)) // past the settle resend

    expect(received.length).toBeLessThan(10)
    expect(received.at(-1)).toEqual([9, 9])
  })

  it('a held position never arrives after "left the board"', async () => {
    const { a, b } = await aliceAndBob()
    const received: Array<[number, number] | null> = []
    b.client.on('cursor:move', ({ point }) => received.push(point))

    a.client.emit('cursor:move', { point: [1, 1] })
    a.client.emit('cursor:move', { point: [2, 2] }) // held for a moment
    a.client.emit('cursor:move', { point: null })
    await new Promise((r) => setTimeout(r, 400))

    expect(received.at(-1)).toBeNull()
  })

  it("a burst of live previews ends on the newest one", async () => {
    const { a, b } = await aliceAndBob()
    const ids: string[] = []
    b.client.on('draft:update', ({ shapes }) => ids.push(shapes.map((s) => s.id).join()))
    for (let i = 0; i < 5; i++) a.client.emit('draft:update', { shapes: [rect(`p${i}`)] })
    await new Promise((r) => setTimeout(r, 400))
    expect(ids.at(-1)).toBe('p4')
  })

  it('passes selections on, and drops malformed ones', async () => {
    const { a, b } = await aliceAndBob()
    const toB = next(b.client, 'selection:change')
    a.client.emit('selection:change', { ids: ['s1', 's2'] })
    expect(await toB).toEqual({ userId: 'alice', ids: ['s1', 's2'] })

    const junk = next(b.client, 'selection:change', QUIET_MS)
    a.client.emit('selection:change', { ids: 'nope' as unknown as string[] })
    a.client.emit('selection:change', { ids: [42] as unknown as string[] })
    expect(await junk).toBe(TIMEOUT)
  })

  it('passes live previews on with the sender stamped in, and drops broken shapes', async () => {
    const { a, b } = await aliceAndBob()
    const toB = next(b.client, 'draft:update')
    a.client.emit('draft:update', { shapes: [rect('d1'), rect('d2')] })
    expect(await toB).toMatchObject({ userId: 'alice', shapes: [{ id: 'd1', updatedBy: 'alice' }, { id: 'd2', updatedBy: 'alice' }] })

    await new Promise((r) => setTimeout(r, 300)) // past the reliable resend of that preview
    const junk = next(b.client, 'draft:update', QUIET_MS)
    a.client.emit('draft:update', { shapes: [rect('d3'), { ...rect('d4'), width: -5 }] }) // one bad shape spoils the message
    a.client.emit('draft:update', { shapes: 'nope' as never })
    expect(await junk).toBe(TIMEOUT)

    const done = next(b.client, 'draft:update')
    a.client.emit('draft:update', { shapes: [] })
    expect(await done).toEqual({ userId: 'alice', shapes: [] })
  })

  it('drops live previews with more shapes than the limit', async () => {
    const { a, b } = await aliceAndBob()
    const toB = next(b.client, 'draft:update', QUIET_MS)
    a.client.emit('draft:update', { shapes: Array.from({ length: LIMITS.maxLiveShapes + 1 }, (_, i) => rect(`s${i}`)) })
    expect(await toB).toBe(TIMEOUT)
  })

  it('ignores live activity from a connection that never joined', async () => {
    const { b } = await aliceAndBob()
    const stranger = client()
    const leak = next(b.client, 'cursor:move', QUIET_MS)
    stranger.emit('cursor:move', { point: [1, 1] })
    expect(await leak).toBe(TIMEOUT)
  })
})
