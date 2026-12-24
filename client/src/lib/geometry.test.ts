import { describe, expect, it } from 'vitest'
import { isFarEnough, outlineToSvgPath, toCanvasPoint } from './geometry'

describe('toCanvasPoint', () => {
  it('subtracts the canvas offset from the screen position', () => {
    const rect = { left: 100, top: 40 } as DOMRect
    expect(toCanvasPoint(150, 90, rect)).toEqual([50, 50])
  })
})

describe('isFarEnough', () => {
  it('rejects points closer than the minimum distance', () => {
    expect(isFarEnough([0, 0], [0.5, 0.5])).toBe(false)
  })

  it('accepts points at or beyond the minimum distance', () => {
    expect(isFarEnough([0, 0], [3, 4], 5)).toBe(true)
  })
})

describe('outlineToSvgPath', () => {
  it('returns an empty path for too few points', () => {
    expect(outlineToSvgPath([[0, 0], [1, 1]])).toBe('')
  })

  it('returns a closed path that starts at the first point', () => {
    const d = outlineToSvgPath([[0, 0], [10, 0], [10, 10], [0, 10]])
    expect(d.startsWith('M0.00,0.00')).toBe(true)
    expect(d.endsWith('Z')).toBe(true)
  })
})
