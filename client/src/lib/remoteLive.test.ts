import { describe, expect, it } from 'vitest'
import type { Shape } from '@shared/types'
import { splitRemoteLive } from './remoteLive'

const rect = (id: string, x = 0): Shape =>
  ({ id, type: 'rect', x, y: 0, width: 10, height: 10, color: '#000', strokeWidth: 2, updatedAt: 1, updatedBy: 'u' }) as Shape

describe('splitRemoteLive', () => {
  it('treats previews of shapes on the board as edits that replace them', () => {
    const { edits, added } = splitRemoteLive(new Map([['bob', [rect('s1', 50)]]]), new Set(['s1']))
    expect(edits.get('s1')?.x).toBe(50)
    expect(added).toEqual([])
  })

  it('treats previews of shapes not on the board yet as new drafts', () => {
    const { edits, added } = splitRemoteLive(new Map([['bob', [rect('new')]]]), new Set(['s1']))
    expect(edits.size).toBe(0)
    expect(added).toEqual([{ key: 'bob:new', shape: rect('new') }])
  })

  it('handles several people and a group move at once', () => {
    const byUser = new Map([
      ['bob', [rect('s1', 5), rect('s2', 5)]],
      ['ann', [rect('draft')]],
    ])
    const { edits, added } = splitRemoteLive(byUser, new Set(['s1', 's2']))
    expect([...edits.keys()]).toEqual(['s1', 's2'])
    expect(added.map((a) => a.key)).toEqual(['ann:draft'])
  })
})
