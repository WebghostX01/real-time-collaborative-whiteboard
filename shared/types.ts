// The single source of truth for what a shape looks like.
// Client and server both import this file, so they can never disagree.

export type ShapeType = 'pen' | 'rect' | 'ellipse' | 'line' | 'text'

/**
 * A point as [x, y], or [x, y, pressure] when a stylus reported real pressure (0 to 1).
 * Mouse and touch points leave pressure out, and the renderer simulates it from speed.
 */
export type Point = [x: number, y: number, pressure?: number]

/** Fields every shape has, whatever its type. */
interface BaseShape {
  /** Unique id (crypto.randomUUID) so every client can point at the same shape. */
  id: string
  /** Top-left position in canvas coordinates, never screen pixels. */
  x: number
  y: number
  color: string
  strokeWidth: number
  /** Timestamp (ms) of the last change, used for last-write-wins. */
  updatedAt: number
  /** User id of whoever changed it last. */
  updatedBy: string
}

/** Freehand stroke. Points are relative to (x, y), so moving it only changes x and y. */
export interface PenShape extends BaseShape {
  type: 'pen'
  points: Point[]
}

/** Rectangle or ellipse filling the box at (x, y) with size width × height (always positive). */
export interface BoxShape extends BaseShape {
  type: 'rect' | 'ellipse'
  width: number
  height: number
}

/**
 * Straight line from (x, y) to (x + width, y + height).
 * Unlike boxes, width and height can be negative: they hold the line's direction.
 */
export interface LineShape extends BaseShape {
  type: 'line'
  width: number
  height: number
}

/**
 * Text whose top-left corner is at (x, y). Width and height are measured
 * when the text is committed, so its bounds can be worked out from data
 * alone (for selection now, and server-side validation later).
 */
export interface TextShape extends BaseShape {
  type: 'text'
  text: string
  fontSize: number
  width: number
  height: number
}

/**
 * A "discriminated union": checking `shape.type` tells TypeScript which
 * fields exist, e.g. inside `if (shape.type === 'pen')` it knows about `points`.
 */
export type Shape = PenShape | BoxShape | LineShape | TextShape

/** Omit that works per member of a union instead of collapsing it to shared keys. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

/**
 * The fields a `shape:update` may change. A shape's id and type never change,
 * so they are left out.
 */
export type ShapeChanges = Partial<DistributiveOmit<Shape, 'id' | 'type'>>
