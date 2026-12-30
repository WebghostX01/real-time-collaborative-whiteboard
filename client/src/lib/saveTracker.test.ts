import { describe, expect, it, vi } from 'vitest'
import { createSaveTracker } from './saveTracker'

describe('createSaveTracker', () => {
  it('is idle until this tab changes something', () => {
    expect(createSaveTracker().getState()).toBe('idle')
  })

  it('is saving until the server confirms every change sent', () => {
    const t = createSaveTracker()
    t.sent(3)
    expect(t.getState()).toBe('saving')
    t.saved(2)
    expect(t.getState()).toBe('saving') // one change still not confirmed
    t.saved(3)
    expect(t.getState()).toBe('saved')
  })

  it('goes back to saving when more changes are sent', () => {
    const t = createSaveTracker()
    t.sent(1)
    t.saved(1)
    t.sent(1)
    expect(t.getState()).toBe('saving')
  })

  it('ignores an out-of-date confirmation that arrives late', () => {
    const t = createSaveTracker()
    t.sent(2)
    t.saved(2)
    t.saved(1)
    expect(t.getState()).toBe('saved')
  })

  it('starts counting again on a new connection', () => {
    const t = createSaveTracker()
    t.sent(5)
    t.reset()
    t.sent(1)
    t.saved(1) // the new connection's first change: fully saved
    expect(t.getState()).toBe('saved')
  })

  it('tells subscribers when something changes, and stops after unsubscribing', () => {
    const t = createSaveTracker()
    const listener = vi.fn()
    const unsubscribe = t.subscribe(listener)
    t.sent(1)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    t.saved(1)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
