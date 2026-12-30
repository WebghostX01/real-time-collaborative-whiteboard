import { describe, expect, it } from 'vitest'
import type { Shape } from '@shared/types'
import { thumbnailView } from './thumbnail'

const rect = (x: number, y: number, width: number, height: number): Shape => ({
  id: `r${x}`, type: 'rect', x, y, width, height, color: '#000', strokeWidth: 2, updatedAt: 1, updatedBy: 'u',
})

describe('thumbnailView', () => {
  it('is null for an empty board', () => {
    expect(thumbnailView([], 1.6)).toBeNull()
  })
  it('matches the card shape and contains every shape', () => {
    const shapes = [rect(0, 0, 1000, 100), rect(200, 900, 100, 100)]
    const v = thumbnailView(shapes, 1.6)!
    expect(v.width / v.height).toBeCloseTo(1.6)
    expect(v.x).toBeLessThan(0)
    expect(v.y).toBeLessThan(0)
    expect(v.x + v.width).toBeGreaterThan(1000)
    expect(v.y + v.height).toBeGreaterThan(1000)
  })
  it('is centred on the drawing', () => {
    const v = thumbnailView([rect(5000, 5000, 600, 600)], 1.6)!
    expect(v.x + v.width / 2).toBeCloseTo(5300)
    expect(v.y + v.height / 2).toBeCloseTo(5300)
  })
  it("doesn't blow a single small shape up to fill the card", () => {
    const v = thumbnailView([rect(0, 0, 10, 10)], 1.6)!
    expect(v.width).toBeGreaterThanOrEqual(400)
  })
})
