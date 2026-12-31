import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLiveRelay } from '../src/liveRelay.ts'

let sent: Array<[number, boolean]>
let relay: ReturnType<typeof createLiveRelay<number>>

beforeEach(() => {
  vi.useFakeTimers()
  sent = []
  relay = createLiveRelay<number>((p, reliable) => sent.push([p, reliable]), { minIntervalMs: 15, settleMs: 200 })
})
afterEach(() => vi.useRealTimers())

describe('createLiveRelay', () => {
  it('sends the first message straight away, as droppable', () => {
    relay.push(1)
    expect(sent).toEqual([[1, false]])
  })

  it('never drops the newest of a burst: holds it and sends it when the interval is up', () => {
    relay.push(1)
    relay.push(2) // 0 ms later
    relay.push(3)
    expect(sent).toEqual([[1, false]])
    vi.advanceTimersByTime(15)
    expect(sent).toEqual([[1, false], [3, false]]) // 2 was superseded, 3 kept
  })

  it('caps the rate under a flood', () => {
    for (let i = 0; i < 100; i++) {
      relay.push(i)
      vi.advanceTimersByTime(1)
    }
    // 100 ms of messages every 1 ms: about one per 15 ms goes out, not 100
    expect(sent.filter(([, r]) => !r).length).toBeLessThanOrEqual(8)
  })

  it('resends the newest reliably once things go quiet', () => {
    relay.push(1)
    vi.advanceTimersByTime(50)
    relay.push(2)
    vi.advanceTimersByTime(199)
    expect(sent).toEqual([[1, false], [2, false]])
    vi.advanceTimersByTime(1)
    expect(sent).toEqual([[1, false], [2, false], [2, true]])
    vi.advanceTimersByTime(1000)
    expect(sent).toHaveLength(3) // once, not repeatedly
  })

  it('stop sends the final message reliably and cancels anything waiting', () => {
    relay.push(1)
    relay.push(2) // held
    relay.stop(0)
    vi.advanceTimersByTime(1000)
    expect(sent).toEqual([[1, false], [0, true]]) // 2 never appears after the stop
  })

  it('reset forgets everything without sending', () => {
    relay.push(1)
    relay.push(2)
    relay.reset()
    vi.advanceTimersByTime(1000)
    expect(sent).toEqual([[1, false]])
  })
})
