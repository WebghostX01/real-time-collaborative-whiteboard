import type { Shape } from '@shared/types'
import type { Box } from './geometry'

type Vec = [number, number]

/** Distance from point p to the line segment a–b. */
export function distanceToSegment(p: Vec, a: Vec, b: Vec): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return Math.hypot(p[0] - a[0], p[1] - a[1])
  // How far along the segment the closest point is, clamped to the segment's ends.
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

/**
 * The smallest box that contains the shape as drawn, including stroke width.
 * Width and height are always positive.
 */
export function getBounds(shape: Shape): Box {
  switch (shape.type) {
    case 'pen': {
      const xs = shape.points.map((p) => p[0])
      const ys = shape.points.map((p) => p[1])
      const pad = shape.strokeWidth // ink is drawn at 2 × strokeWidth, so its radius is strokeWidth
      const minX = Math.min(...xs)
      const minY = Math.min(...ys)
      return {
        x: shape.x + minX - pad,
        y: shape.y + minY - pad,
        width: Math.max(...xs) - minX + pad * 2,
        height: Math.max(...ys) - minY + pad * 2,
      }
    }
    case 'line': {
      const pad = shape.strokeWidth / 2
      return {
        x: Math.min(shape.x, shape.x + shape.width) - pad,
        y: Math.min(shape.y, shape.y + shape.height) - pad,
        width: Math.abs(shape.width) + pad * 2,
        height: Math.abs(shape.height) + pad * 2,
      }
    }
    case 'rect':
    case 'ellipse': {
      const pad = shape.strokeWidth / 2
      return { x: shape.x - pad, y: shape.y - pad, width: shape.width + pad * 2, height: shape.height + pad * 2 }
    }
    case 'text':
      return { x: shape.x, y: shape.y, width: shape.width, height: shape.height }
  }
}

const inBox = (p: Vec, b: Box) => p[0] >= b.x && p[0] <= b.x + b.width && p[1] >= b.y && p[1] <= b.y + b.height

const grow = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, width: b.width + by * 2, height: b.height + by * 2 })

/**
 * True when p is on the visible ink of the shape: its outline or stroke,
 * give or take `tolerance` px so thin lines are still easy to grab.
 * Text counts as solid.
 */
export function hitsStroke(shape: Shape, p: Vec, tolerance: number): boolean {
  // Quick reject: far outside the bounds can't be a hit.
  if (!inBox(p, grow(getBounds(shape), tolerance))) return false

  const reach = shape.strokeWidth / 2 + tolerance

  switch (shape.type) {
    case 'pen': {
      const local: Vec = [p[0] - shape.x, p[1] - shape.y]
      const inkReach = shape.strokeWidth + tolerance
      const pts = shape.points
      if (pts.length === 1) return Math.hypot(local[0] - pts[0][0], local[1] - pts[0][1]) <= inkReach
      for (let i = 1; i < pts.length; i++) {
        if (distanceToSegment(local, [pts[i - 1][0], pts[i - 1][1]], [pts[i][0], pts[i][1]]) <= inkReach) return true
      }
      return false
    }
    case 'line':
      return distanceToSegment(p, [shape.x, shape.y], [shape.x + shape.width, shape.y + shape.height]) <= reach
    case 'rect': {
      // On the outline = inside the box grown by `reach`, but not inside the box shrunk by it.
      const box = { x: shape.x, y: shape.y, width: shape.width, height: shape.height }
      const inner = grow(box, -reach)
      return inBox(p, grow(box, reach)) && !(inner.width > 0 && inner.height > 0 && inBox(p, inner))
    }
    case 'ellipse': {
      const rx = Math.max(shape.width / 2, 0.5)
      const ry = Math.max(shape.height / 2, 0.5)
      const cx = shape.x + shape.width / 2
      const cy = shape.y + shape.height / 2
      // 1 means exactly on the ellipse; scale the gap by the smaller radius to get roughly px.
      const d = Math.hypot((p[0] - cx) / rx, (p[1] - cy) / ry)
      return Math.abs(d - 1) * Math.min(rx, ry) <= reach
    }
    case 'text':
      return inBox(p, grow(getBounds(shape), tolerance))
  }
}

/** True when p is inside a closed hollow shape (rect or ellipse). */
export function hitsInside(shape: Shape, p: Vec): boolean {
  if (shape.type === 'rect') return inBox(p, { x: shape.x, y: shape.y, width: shape.width, height: shape.height })
  if (shape.type === 'ellipse') {
    const rx = shape.width / 2
    const ry = shape.height / 2
    if (rx <= 0 || ry <= 0) return false
    return Math.hypot((p[0] - shape.x - rx) / rx, (p[1] - shape.y - ry) / ry) <= 1
  }
  return false
}

/**
 * The shape a click at p means to grab, or null.
 *
 * Two passes, each from the top of the stack down:
 *   1. something whose ink is under the pointer
 *   2. otherwise, a hollow shape the pointer is inside
 * So a small doodle inside a big rectangle stays clickable, and clicking the
 * empty middle of the rectangle still grabs the rectangle.
 */
export function shapeAtPoint(shapes: Shape[], p: Vec, tolerance: number): Shape | null {
  for (let i = shapes.length - 1; i >= 0; i--) {
    if (hitsStroke(shapes[i], p, tolerance)) return shapes[i]
  }
  for (let i = shapes.length - 1; i >= 0; i--) {
    if (hitsInside(shapes[i], p)) return shapes[i]
  }
  return null
}

/** True when `inner` lies completely inside `outer`. Used by the selection box. */
export function containsBox(outer: Box, inner: Box): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  )
}

/** The box around several boxes, or null for none. */
export function unionBoxes(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null
  const minX = Math.min(...boxes.map((b) => b.x))
  const minY = Math.min(...boxes.map((b) => b.y))
  const maxX = Math.max(...boxes.map((b) => b.x + b.width))
  const maxY = Math.max(...boxes.map((b) => b.y + b.height))
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}
