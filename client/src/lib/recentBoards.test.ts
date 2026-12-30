import { describe, expect, it } from 'vitest'
import { parseRecent, upsertRecent, type RecentBoard } from './recentBoards'

const board = (id: string, visitedAt = 1): RecentBoard => ({ id, title: `Board ${id}`, visitedAt })

describe('upsertRecent', () => {
  it('puts a new board first', () => {
    expect(upsertRecent([board('aaaaaaaa')], board('bbbbbbbb')).map((b) => b.id)).toEqual(['bbbbbbbb', 'aaaaaaaa'])
  })
  it('moves a revisited board to the front without duplicating it, with its new title', () => {
    const list = [board('aaaaaaaa'), board('bbbbbbbb')]
    const next = upsertRecent(list, { id: 'bbbbbbbb', title: 'Renamed', visitedAt: 2 })
    expect(next).toEqual([{ id: 'bbbbbbbb', title: 'Renamed', visitedAt: 2 }, board('aaaaaaaa')])
  })
  it('keeps at most max boards, dropping the oldest', () => {
    const list = ['a', 'b', 'c'].map((c) => board(c.repeat(8)))
    expect(upsertRecent(list, board('dddddddd'), 3).map((b) => b.id)).toEqual(['dddddddd', 'aaaaaaaa', 'bbbbbbbb'])
  })
})

describe('parseRecent', () => {
  it('keeps good entries and drops malformed ones', () => {
    const raw = [board('aaaaaaaa'), { id: '../etc', title: 'x', visitedAt: 1 }, { id: 'bbbbbbbb', title: '   ', visitedAt: 1 }, { id: 'cccccccc', title: 'ok' }, null, 'junk']
    expect(parseRecent(raw)).toEqual([board('aaaaaaaa')])
  })
  it('returns an empty list for anything that is not a list', () => {
    expect(parseRecent({})).toEqual([])
    expect(parseRecent(null)).toEqual([])
  })
})
