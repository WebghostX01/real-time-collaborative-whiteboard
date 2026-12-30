import { encode } from 'uqr'

/**
 * A QR code as one SVG path: one small square per dark module, merged into
 * horizontal runs so a typical link is a few hundred commands, not thousands.
 */
export function qrPath(text: string): { size: number; d: string } {
  const { size, data } = encode(text, { ecc: 'M', border: 2 })
  let d = ''
  data.forEach((row, y) => {
    let x = 0
    while (x < size) {
      if (!row[x]) {
        x++
        continue
      }
      const start = x
      while (x < size && row[x]) x++
      d += `M${start} ${y}h${x - start}v1h${start - x}z`
    }
  })
  return { size, d }
}
