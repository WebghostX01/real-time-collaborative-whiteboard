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

/** Modifier keys held while dragging out a shape. */
export interface Modifiers {
  /** Rect/ellipse: keep it square. Line: snap to 15° steps. */
  shift: boolean
  /** Draw outward from the start point as the centre. */
  alt: boolean
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

type Vec = [number, number]

/** -1 or 1. Unlike Math.sign, never 0, so a zero-size drag still has a direction. */
const direction = (n: number) => (n < 0 ? -1 : 1)

/**
 * The box for a rect or ellipse dragged from `start` to `end`.
 * Width and height are always positive: dragging up or left moves x/y
 * instead of producing a negative size.
 */
export function dragBox(start: Vec, end: Vec, mods: Modifiers): Box {
  let dx = end[0] - start[0]
  let dy = end[1] - start[1]

  if (mods.shift) {
    const size = Math.max(Math.abs(dx), Math.abs(dy))
    dx = direction(dx) * size
    dy = direction(dy) * size
  }

  if (mods.alt) {
    // The start point is the centre, so the box reaches out in both directions.
    return { x: start[0] - Math.abs(dx), y: start[1] - Math.abs(dy), width: Math.abs(dx) * 2, height: Math.abs(dy) * 2 }
  }

  return {
    x: Math.min(start[0], start[0] + dx),
    y: Math.min(start[1], start[1] + dy),
    width: Math.abs(dx),
    height: Math.abs(dy),
  }
}

const SNAP_ANGLE = Math.PI / 12 // 15°

/**
 * The line dragged from `start` to `end`, as a start point plus an offset.
 * Width and height may be negative here: for a line they hold its direction.
 */
export function dragLine(start: Vec, end: Vec, mods: Modifiers): Box {
  let dx = end[0] - start[0]
  let dy = end[1] - start[1]

  if (mods.shift) {
    const length = Math.hypot(dx, dy)
    const angle = Math.round(Math.atan2(dy, dx) / SNAP_ANGLE) * SNAP_ANGLE
    dx = Math.cos(angle) * length
    dy = Math.sin(angle) * length
  }

  if (mods.alt) {
    return { x: start[0] - dx, y: start[1] - dy, width: dx * 2, height: dy * 2 }
  }
  return { x: start[0], y: start[1], width: dx, height: dy }
}

/** Shapes smaller than this (in px) count as an accidental click and are discarded. */
export const MIN_SHAPE_SIZE = 3

export function isTooSmall(box: Box): boolean {
  return Math.hypot(box.width, box.height) < MIN_SHAPE_SIZE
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
