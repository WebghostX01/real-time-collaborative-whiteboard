// Integration tests for presence: who's on a board, their names and colours.

import { describe, expect, it } from 'vitest'
import type { PresencePayload } from '../../shared/events.ts'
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
