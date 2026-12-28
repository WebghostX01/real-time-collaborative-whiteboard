import { describe, expect, it } from 'vitest'
import { actionBarPosition, RESERVED_BOTTOM, RESERVED_TOP } from './actionBar'

const view = { width: 1000, height: 800 }
const bar = { width: 100, height: 40 }

describe('actionBarPosition', () => {
  it('sits centred just above the selection', () => {
    const pos = actionBarPosition({ x: 400, y: 300, width: 200, height: 100 }, view, bar)
    expect(pos).toEqual({ x: 450, y: 250, placement: 'above' })
  })

  it('moves below the selection when there is no room above', () => {
    const pos = actionBarPosition({ x: 400, y: 80, width: 200, height: 100 }, view, bar)
    expect(pos.placement).toBe('below')
    expect(pos.y).toBe(190)
  })

  it('stays on screen near the left and right edges', () => {
    expect(actionBarPosition({ x: -50, y: 300, width: 60, height: 60 }, view, bar).x).toBe(8)
    expect(actionBarPosition({ x: 980, y: 300, width: 60, height: 60 }, view, bar).x).toBe(view.width - bar.width - 8)
  })

  it('never hides under the toolbars, even for a selection filling the screen', () => {
    const pos = actionBarPosition({ x: 0, y: 0, width: 1000, height: 800 }, view, bar)
    expect(pos.y).toBeGreaterThanOrEqual(RESERVED_TOP)
    expect(pos.y + bar.height).toBeLessThanOrEqual(view.height - RESERVED_BOTTOM)
  })
})
