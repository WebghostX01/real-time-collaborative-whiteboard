import { describe, expect, it } from 'vitest'
import { LIMITS } from '@shared/limits'
import { cleanName, initials, pickColor, PRESENCE_COLORS, type PresenceUser } from '@shared/presence'
import { avatarLayout, nameList } from './avatars'
import { randomName } from './identity'

const user = (id: string, name = id): PresenceUser => ({ id, name, color: PRESENCE_COLORS[0] })

describe('cleanName', () => {
  it('trims and collapses spaces, and turns control characters into spaces', () => {
    expect(cleanName('  Ada\n\tLovelace   ')).toBe('Ada Lovelace')
  })

  it('refuses empty, too-long and non-text names', () => {
    expect(cleanName('   ')).toBeNull()
    expect(cleanName('x'.repeat(LIMITS.maxNameLength + 1))).toBeNull()
    expect(cleanName('x'.repeat(LIMITS.maxNameLength))).not.toBeNull()
    expect(cleanName(42)).toBeNull()
    expect(cleanName(null)).toBeNull()
  })
})

describe('pickColor', () => {
  it('keeps the preferred colour when nobody else has it', () => {
    expect(pickColor([PRESENCE_COLORS[0]], PRESENCE_COLORS[3])).toBe(PRESENCE_COLORS[3])
  })

  it('picks the first free colour when the preferred one is taken or missing', () => {
    expect(pickColor([PRESENCE_COLORS[0]], PRESENCE_COLORS[0])).toBe(PRESENCE_COLORS[1])
    expect(pickColor([PRESENCE_COLORS[0], PRESENCE_COLORS[1]])).toBe(PRESENCE_COLORS[2])
  })

  it('ignores a preferred value that is not a palette colour', () => {
    expect(pickColor([], 'red')).toBe(PRESENCE_COLORS[0])
  })

  it('reuses the least-used colour once every colour is taken', () => {
    const taken = [...PRESENCE_COLORS, PRESENCE_COLORS[0]] // everyone once, the first twice
    expect(pickColor(taken)).toBe(PRESENCE_COLORS[1])
  })
})

describe('initials', () => {
  it('takes up to two initials', () => {
    expect(initials('Swift Otter')).toBe('SO')
    expect(initials('ada')).toBe('A')
    expect(initials('Grace Brewster Hopper')).toBe('GB')
  })

  it('handles emoji and accented letters as whole characters', () => {
    expect(initials('🦊 fox')).toBe('🦊F')
    expect(initials('élodie')).toBe('É')
  })
})

describe('randomName', () => {
  it('makes an "Adjective Animal" name that is always valid', () => {
    for (const r of [0, 0.5, 0.999999]) {
      const name = randomName(() => r)
      expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
      expect(cleanName(name)).toBe(name)
    }
  })
})

describe('avatarLayout', () => {
  const self = user('me', 'Me')

  it('puts you first, then the others in join order', () => {
    const { shown, hidden } = avatarLayout([user('a'), self, user('b')], self)
    expect(shown.map((u) => u.id)).toEqual(['me', 'a', 'b'])
    expect(hidden).toEqual([])
  })

  it('shows you even before the server has listed you', () => {
    expect(avatarLayout([], self).shown).toEqual([self])
  })

  it('folds the rest into "+N" when there are more than fit', () => {
    const others = ['a', 'b', 'c', 'd', 'e'].map((id) => user(id))
    const { shown, hidden } = avatarLayout(others, self, 4)
    expect(shown.map((u) => u.id)).toEqual(['me', 'a', 'b'])
    expect(hidden.map((u) => u.id)).toEqual(['c', 'd', 'e'])
  })

  it('does not fold when exactly the maximum are here', () => {
    const { shown, hidden } = avatarLayout(['a', 'b', 'c'].map((id) => user(id)), self, 4)
    expect(shown).toHaveLength(4)
    expect(hidden).toEqual([])
  })
})

describe('nameList', () => {
  it('reads naturally', () => {
    expect(nameList([user('a', 'Ada')])).toBe('Ada')
    expect(nameList([user('a', 'Ada'), user('g', 'Grace')])).toBe('Ada and Grace')
    expect(nameList(['A', 'B', 'C', 'D', 'E'].map((n) => user(n, n)))).toBe('A, B, C and 2 others')
    expect(nameList(['A', 'B', 'C', 'D'].map((n) => user(n, n)))).toBe('A, B, C and 1 other')
  })
})
