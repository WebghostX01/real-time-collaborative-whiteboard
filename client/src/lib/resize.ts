import type { LineShape, Shape, ShapeChanges } from '@shared/types'
import { dragLine, type Box, type Modifiers } from './geometry'
import { getBounds, unionBoxes } from './hitTest'

type Vec = [number, number]

/** The eight resize handles, named by compass direction. */
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

/** A single line is resized by dragging one of its two ends instead. */
export type LineEnd = 'start' | 'end'

const ALL_HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const CORNERS: Handle[] = ['nw', 'ne', 'se', 'sw']

export const HANDLE_CURSORS: Record<Handle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
}

/** Which side each handle sits on: -1 left/top, 0 middle, 1 right/bottom. */
const SIDE_X: Record<Handle, -1 | 0 | 1> = { nw: -1, w: -1, sw: -1, n: 0, s: 0, ne: 1, e: 1, se: 1 }
const SIDE_Y: Record<Handle, -1 | 0 | 1> = { nw: -1, n: -1, ne: -1, w: 0, e: 0, sw: 1, s: 1, se: 1 }

const isCorner = (h: Handle) => SIDE_X[h] !== 0 && SIDE_Y[h] !== 0

/** Space between the shapes and the selection outline, so the outline never touches the ink. */
export const SELECTION_GAP = 4

/** The selection outline around some shapes (bounds plus a small gap), or null for none. */
export function selectionBox(shapes: Shape[]): Box | null {
  const box = unionBoxes(shapes.map(getBounds))
  if (!box) return null
  return { x: box.x - SELECTION_GAP, y: box.y - SELECTION_GAP, width: box.width + SELECTION_GAP * 2, height: box.height + SELECTION_GAP * 2 }
}

/** Below this size (px), edge handles crowd the corners, so they're hidden. */
const MIN_BOX_FOR_EDGE_HANDLES = 24

/**
 * Which handles a selection gets:
 *  - a single line: none (it uses its two end handles instead)
 *  - a single text: corners only, since text can only scale evenly
 *  - otherwise all eight, minus edge handles on a very thin box
 */
export function handlesFor(selected: Shape[], box: Box): Handle[] {
  if (selected.length === 1 && selected[0].type === 'line') return []
  if (selected.length === 1 && selected[0].type === 'text') return CORNERS
  return ALL_HANDLES.filter((h) => {
    if (SIDE_X[h] === 0 && box.width < MIN_BOX_FOR_EDGE_HANDLES) return false
    if (SIDE_Y[h] === 0 && box.height < MIN_BOX_FOR_EDGE_HANDLES) return false
    return true
  })
}

/** Where a handle sits on the box. */
export function handlePosition(box: Box, h: Handle): Vec {
  return [box.x + ((SIDE_X[h] + 1) / 2) * box.width, box.y + ((SIDE_Y[h] + 1) / 2) * box.height]
}

/** The handle within `radius` px of p, or null. */
export function handleAtPoint(box: Box, handles: Handle[], p: Vec, radius: number): Handle | null {
  for (const h of handles) {
    const [hx, hy] = handlePosition(box, h)
    if (Math.abs(p[0] - hx) <= radius && Math.abs(p[1] - hy) <= radius) return h
  }
  return null
}

/** The two ends of a line, in canvas coordinates. */
export function lineEnds(line: LineShape): Record<LineEnd, Vec> {
  return { start: [line.x, line.y], end: [line.x + line.width, line.y + line.height] }
}

/**
 * A resize, described as scaling around a fixed point (the anchor).
 * A negative scale means the shape was dragged past the anchor: a flip.
 */
export interface ResizeTransform {
  anchor: Vec
  sx: number
  sy: number
}

/**
 * The selection box can't be squashed below this size (px). A zero scale would
 * erase a pen stroke's points for good, and a near-zero one would lose detail
 * to rounding that resizing back up can't recover.
 */
export const MIN_RESIZE = 8

/**
 * Works out how a drag on `handle` by (dx, dy) resizes `box`.
 *
 * Normally the opposite side or corner stays put. Alt keeps the centre put.
 * Shift (or `lockAspect`, used for text) keeps the proportions.
 */
export function resizeTransform(box: Box, handle: Handle, delta: Vec, mods: Modifiers, lockAspect = false): ResizeTransform {
  const sideX = SIDE_X[handle]
  const sideY = SIDE_Y[handle]
  const centre: Vec = [box.x + box.width / 2, box.y + box.height / 2]

  // The fixed point on each axis: the centre with Alt, otherwise the opposite side.
  let anchorX = mods.alt || sideX === 0 ? centre[0] : sideX === 1 ? box.x : box.x + box.width
  let anchorY = mods.alt || sideY === 0 ? centre[1] : sideY === 1 ? box.y : box.y + box.height

  /** Scale on one axis: how far the dragged edge now is from the anchor, versus before. */
  const axisScale = (side: number, edge: number, anchor: number, d: number) => {
    const before = edge - anchor
    return side === 0 || before === 0 ? 1 : (edge + d - anchor) / before
  }
  let sx = axisScale(sideX, sideX === 1 ? box.x + box.width : box.x, anchorX, delta[0])
  let sy = axisScale(sideY, sideY === 1 ? box.y + box.height : box.y, anchorY, delta[1])

  if (mods.shift || lockAspect) {
    if (isCorner(handle)) {
      // Follow whichever axis was dragged further, keep each axis's own flip.
      const s = Math.max(Math.abs(sx), Math.abs(sy))
      sx = Math.sign(sx || 1) * s
      sy = Math.sign(sy || 1) * s
    } else if (sideX === 0) {
      // Top/bottom edge: the width follows, growing evenly around the centre.
      sx = Math.abs(sy)
      anchorX = centre[0]
    } else {
      sy = Math.abs(sx)
      anchorY = centre[1]
    }
  }

  // Never squash a side below the minimum size; keep the direction (flip) though.
  const clamp = (s: number, size: number) => (size > 0 && Math.abs(s) * size < MIN_RESIZE ? Math.sign(s || 1) * (MIN_RESIZE / size) : s)
  return { anchor: [anchorX, anchorY], sx: clamp(sx, box.width), sy: clamp(sy, box.height) }
}

/** Rounds to 2 decimals so repeated resizes don't pile up floating-point noise. */
const round = (n: number) => Math.round(n * 100) / 100 || 0 // `|| 0` turns -0 (from mirroring 0) into 0

/**
 * Applies a resize to one shape. Stroke width never changes: resizing changes
 * size, the width buttons change weight.
 */
export function resizeShape(shape: Shape, t: ResizeTransform): Shape {
  const map = (x: number, y: number): Vec => [t.anchor[0] + (x - t.anchor[0]) * t.sx, t.anchor[1] + (y - t.anchor[1]) * t.sy]
  const [x1, y1] = map(shape.x, shape.y)

  switch (shape.type) {
    case 'rect':
    case 'ellipse': {
      const [x2, y2] = map(shape.x + shape.width, shape.y + shape.height)
      // A flip just swaps which corner is top-left: size stays positive.
      return { ...shape, x: round(Math.min(x1, x2)), y: round(Math.min(y1, y2)), width: round(Math.abs(x2 - x1)), height: round(Math.abs(y2 - y1)) }
    }
    case 'line': {
      const [x2, y2] = map(shape.x + shape.width, shape.y + shape.height)
      // Lines keep their direction, so negative width/height is fine here.
      return { ...shape, x: round(x1), y: round(y1), width: round(x2 - x1), height: round(y2 - y1) }
    }
    case 'pen':
      // Points are relative to (x, y), so they just scale; a negative scale mirrors the ink.
      return {
        ...shape,
        x: round(x1),
        y: round(y1),
        points: shape.points.map(([px, py, pressure]) =>
          pressure === undefined ? [round(px * t.sx), round(py * t.sy)] : [round(px * t.sx), round(py * t.sy), pressure],
        ),
      }
    case 'text': {
      // Text can't be stretched or mirrored: scale the font evenly
      // (for an uneven group resize, by the average of both axes).
      const s = Math.sqrt(Math.abs(t.sx * t.sy))
      const [x2, y2] = map(shape.x + shape.width, shape.y + shape.height)
      return {
        ...shape,
        x: round(Math.min(x1, x2)),
        y: round(Math.min(y1, y2)),
        fontSize: round(shape.fontSize * s),
        width: round(shape.width * s),
        height: round(shape.height * s),
      }
    }
  }
}

/** Moves one end of a line. Shift snaps the line to 15° steps around the other end. */
export function moveLineEnd(line: LineShape, end: LineEnd, to: Vec, shift: boolean): LineShape {
  const ends = lineEnds(line)
  const fixed = end === 'start' ? ends.end : ends.start
  const g = dragLine(fixed, to, { shift, alt: false }) // a line from the fixed end to the pointer

  if (end === 'end') return { ...line, x: round(g.x), y: round(g.y), width: round(g.width), height: round(g.height) }
  // Dragging the start: flip it so the line still runs start -> end.
  return { ...line, x: round(g.x + g.width), y: round(g.y + g.height), width: round(-g.width), height: round(-g.height) }
}

/** Just the geometry fields of a shape: what a resize changes, and all a `shape:update` needs to carry. */
export function geometryChanges(shape: Shape): ShapeChanges {
  switch (shape.type) {
    case 'pen':
      return { x: shape.x, y: shape.y, points: shape.points }
    case 'text':
      return { x: shape.x, y: shape.y, fontSize: shape.fontSize, width: shape.width, height: shape.height }
    default:
      return { x: shape.x, y: shape.y, width: shape.width, height: shape.height }
  }
}
