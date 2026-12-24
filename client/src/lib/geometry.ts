import type { Point } from '@shared/types'

/**
 * Converts a pointer position on screen into canvas coordinates.
 * `rect` is the canvas element's box on the page (getBoundingClientRect).
 * Pan and zoom later will only need changes in here.
 */
export function toCanvasPoint(clientX: number, clientY: number, rect: DOMRect): [number, number] {
  return [clientX - rect.left, clientY - rect.top]
}

/**
 * True when `next` is far enough from `last` to be worth keeping.
 * Points closer than `minDistance` add no visible detail, only weight,
 * and every point is a few more bytes to send over the network later.
 */
export function isFarEnough(last: Point, next: Point, minDistance = 1): boolean {
  return Math.hypot(next[0] - last[0], next[1] - last[1]) >= minDistance
}

const average = (a: number, b: number) => (a + b) / 2

/**
 * Turns a stroke outline (a closed polygon from perfect-freehand) into an SVG
 * path string. Curving through the midpoints between outline points (Q, then
 * T to continue the curve) gives smooth edges instead of a jagged polygon.
 */
export function outlineToSvgPath(outline: number[][]): string {
  const len = outline.length
  if (len < 4) return ''

  const fmt = (n: number) => n.toFixed(2)
  let a = outline[0]
  let b = outline[1]
  const c = outline[2]

  let d = `M${fmt(a[0])},${fmt(a[1])} Q${fmt(b[0])},${fmt(b[1])} ${fmt(average(b[0], c[0]))},${fmt(average(b[1], c[1]))} T`

  for (let i = 2; i < len - 1; i++) {
    a = outline[i]
    b = outline[i + 1]
    d += `${fmt(average(a[0], b[0]))},${fmt(average(a[1], b[1]))} `
  }

  return d + 'Z'
}
