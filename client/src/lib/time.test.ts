import { describe, expect, it } from 'vitest'
import { timeAgo } from './time'

const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime()
const ago = (ms: number) => timeAgo(NOW - ms, NOW)
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('timeAgo', () => {
  it('says "just now" for the last few seconds, and for clocks slightly ahead', () => {
    expect(ago(0)).toBe('just now')
    expect(ago(30_000)).toBe('just now')
    expect(ago(-5_000)).toBe('just now')
  })
  it('counts minutes and hours, singular and plural', () => {
    expect(ago(MIN)).toBe('1 minute ago')
    expect(ago(5 * MIN)).toBe('5 minutes ago')
    expect(ago(HOUR)).toBe('1 hour ago')
    expect(ago(3 * HOUR)).toBe('3 hours ago')
  })
  it('says yesterday, then days, then a date', () => {
    expect(ago(DAY)).toBe('yesterday')
    expect(ago(3 * DAY)).toBe('3 days ago')
    expect(ago(30 * DAY)).not.toMatch(/ago|yesterday/)
  })
  it('adds the year only for another year', () => {
    expect(ago(30 * DAY)).not.toMatch(/2026/)
    expect(timeAgo(new Date(2024, 0, 2).getTime(), NOW)).toMatch(/2024/)
  })
})
