import { describe, expect, it } from 'vitest'
import { estimateOffset } from './clock'

describe('estimateOffset', () => {
  it('is zero when the clocks agree', () => {
    // Asked at 1000, answered (server clock) at 1050, heard back at 1100.
    expect(estimateOffset(1000, 1050, 1100)).toBe(0)
  })

  it('is positive when our clock is behind the server', () => {
    expect(estimateOffset(1000, 61_050, 1100)).toBe(60_000)
  })

  it('is negative when our clock is ahead, so a fast laptop cannot win every clash', () => {
    expect(estimateOffset(121_000, 1050, 121_100)).toBe(-120_000)
  })
})
