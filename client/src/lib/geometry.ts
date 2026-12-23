import type { Point } from '@shared/types'

/**
 * Turns pen points into an SVG path string.
 *
 * Joining points with straight lines (L) looks jagged. Instead we draw a
 * quadratic curve (Q) from each midpoint to the next, using the real point
 * as the control point. The stroke passes smoothly near every point.
 */
export function pointsToPath(points: Point[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) {
    // A single click: a zero-length line still shows as a dot thanks to round caps.
    const [x, y] = points[0]
    return `M ${x} ${y} L ${x} ${y}`
  }

  const [startX, startY] = points[0]
  let d = `M ${startX} ${startY}`

  for (let i = 1; i < points.length - 1; i++) {
    const [cx, cy] = points[i]
    const [nx, ny] = points[i + 1]
    const midX = (cx + nx) / 2
    const midY = (cy + ny) / 2
    d += ` Q ${cx} ${cy} ${midX} ${midY}`
  }

  const [endX, endY] = points[points.length - 1]
  d += ` L ${endX} ${endY}`
  return d
}
