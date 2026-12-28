import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ARROW_CURSOR, CROSSHAIR_CURSOR, PEN_CURSOR_MAX, PEN_CURSOR_MIN, penCursor, toolCursor } from './cursors'
import { approach } from './easing'
import { throttle } from './throttle'

describe('throttle', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('sends the first call straight away', () => {
    const fn = vi.fn()
    throttle(fn, 50).call(1)
    expect(fn).toHaveBeenCalledWith(1)
  })

  it('collapses calls in between into one trailing call with the latest value', () => {
    const fn = vi.fn()
    const t = throttle(fn, 50)
    t.call(1)
    t.call(2)
    t.call(3)
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(50)
    expect(fn).toHaveBeenCalledTimes(2)
    expect(fn).toHaveBeenLastCalledWith(3) // the final position is never lost
  })

  it('never sends more often than the interval', () => {
    const fn = vi.fn()
    const t = throttle(fn, 50)
    for (let ms = 0; ms < 500; ms += 5) {
      t.call(ms)
      vi.advanceTimersByTime(5)
    }
    expect(fn.mock.calls.length).toBeLessThanOrEqual(11)
    expect(fn.mock.calls.length).toBeGreaterThanOrEqual(9)
  })

  it('cancel drops a waiting trailing call', () => {
    const fn = vi.fn()
    const t = throttle(fn, 50)
    t.call(1)
    t.call(2)
    t.cancel()
    vi.advanceTimersByTime(100)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})

describe('approach', () => {
  it('moves part of the way, never past the target', () => {
    const next = approach(0, 100, 16)
    expect(next).toBeGreaterThan(0)
    expect(next).toBeLessThan(100)
  })

  it('covers about 63% of the gap after one time constant', () => {
    expect(approach(0, 100, 60, 60)).toBeCloseTo(63.2, 0)
  })

  it('gives the same motion at any frame rate', () => {
    let at60 = 0
    for (let i = 0; i < 6; i++) at60 = approach(at60, 100, 1000 / 60)
    let at120 = 0
    for (let i = 0; i < 12; i++) at120 = approach(at120, 100, 1000 / 120)
    expect(at60).toBeCloseTo(at120, 6)
  })

  it('does nothing for a zero-length frame', () => {
    expect(approach(10, 100, 0)).toBe(10)
  })
})

describe('cursors', () => {
  const decode = (cursor: string) => decodeURIComponent(cursor)

  it('are SVG images with a hotspot and a built-in fallback', () => {
    expect(ARROW_CURSOR).toMatch(/^url\("data:image\/svg\+xml,.+"\) 4 4, default$/)
    expect(CROSSHAIR_CURSOR).toMatch(/\) 12 12, crosshair$/)
  })

  it('shows the pen in the colour you will draw with', () => {
    expect(decode(penCursor('#e5484d', 4))).toContain('fill="#e5484d"')
  })

  it('sizes the pen dot like the stroke, within limits', () => {
    const radius = (c: string) => Number(/r="([\d.]+)" fill="#/.exec(decode(c))![1])
    expect(radius(penCursor('#000', 4))).toBe(4) // width 4 draws 8px ink
    expect(radius(penCursor('#000', 0.5))).toBe(PEN_CURSOR_MIN / 2)
    expect(radius(penCursor('#000', 100))).toBe(PEN_CURSOR_MAX / 2)
  })

  it('picks a cursor per tool, keeping the I-beam for text', () => {
    expect(toolCursor('select', '#000', 4)).toBe(ARROW_CURSOR)
    expect(toolCursor('rect', '#000', 4)).toBe(CROSSHAIR_CURSOR)
    expect(toolCursor('line', '#000', 4)).toBe(CROSSHAIR_CURSOR)
    expect(toolCursor('pen', '#0090ff', 2)).toBe(penCursor('#0090ff', 2))
    expect(toolCursor('text', '#000', 4)).toBe('text')
  })
})
