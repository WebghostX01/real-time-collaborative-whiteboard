import { describe, expect, it } from 'vitest'
import { qrPath } from './qr'

describe('qrPath', () => {
  it('draws a square code with a quiet border', () => {
    const { size, d } = qrPath('https://inkroom.app/board/abcDEF123456')
    // version 3 (29 modules) plus a 2-module border each side, for a link this long at ECC M
    expect(size).toBeGreaterThanOrEqual(25)
    expect(d.startsWith('M')).toBe(true)
    // nothing is drawn in the border
    for (const m of d.matchAll(/M(\d+) (\d+)/g)) {
      expect(Number(m[1])).toBeGreaterThanOrEqual(2)
      expect(Number(m[2])).toBeGreaterThanOrEqual(2)
      expect(Number(m[2])).toBeLessThan(size - 2)
    }
  })
  it('gives different codes for different links', () => {
    expect(qrPath('https://a.example/board/aaaaaaaaaaaa').d).not.toBe(qrPath('https://a.example/board/bbbbbbbbbbbb').d)
  })
})
