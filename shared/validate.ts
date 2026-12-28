// Checks that unknown data really is a shape before we use it.
// The client uses this for saved boards and server data; the server uses it
// for every incoming event, because a payload must never be trusted blindly.

import { LIMITS } from './limits.ts'
import type { Point, Shape } from './types.ts'

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/** A finite number within the board's limits. */
const isCoordinate = (v: unknown): v is number => isNumber(v) && Math.abs(v) <= LIMITS.maxCoordinate
/** A non-empty string of reasonable length (ids, colours). */
const isShortString = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= LIMITS.maxStringLength

function isPoint(v: unknown): v is Point {
  if (!Array.isArray(v) || (v.length !== 2 && v.length !== 3)) return false
  if (!isCoordinate(v[0]) || !isCoordinate(v[1])) return false
  return v.length === 2 || (isNumber(v[2]) && v[2] >= 0 && v[2] <= 1) // pressure is 0 to 1
}

/** True when `v` is a complete, well-formed shape of a known type, within the size limits. */
export function isShape(v: unknown): v is Shape {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>

  // Fields every shape has.
  if (!isShortString(s.id) || !isShortString(s.color) || !isShortString(s.updatedBy)) return false
  if (!isCoordinate(s.x) || !isCoordinate(s.y)) return false
  if (!isNumber(s.strokeWidth) || s.strokeWidth <= 0 || s.strokeWidth > LIMITS.maxStrokeWidth) return false
  if (!isNumber(s.updatedAt)) return false

  // Fields that depend on the type.
  switch (s.type) {
    case 'pen':
      return Array.isArray(s.points) && s.points.length > 0 && s.points.length <= LIMITS.maxPenPoints && s.points.every(isPoint)
    case 'rect':
    case 'ellipse':
      return isCoordinate(s.width) && isCoordinate(s.height) && s.width >= 0 && s.height >= 0
    case 'line':
      return isCoordinate(s.width) && isCoordinate(s.height) // negative is fine: it's the direction
    case 'text':
      return (
        typeof s.text === 'string' &&
        s.text.length <= LIMITS.maxTextLength &&
        isNumber(s.fontSize) &&
        s.fontSize > 0 &&
        s.fontSize <= LIMITS.maxFontSize &&
        isCoordinate(s.width) &&
        isCoordinate(s.height)
      )
    default:
      return false
  }
}

/** Board ids are URL-safe (the nanoid alphabet) and 8 to 32 characters long. */
export function isBoardId(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9_-]{8,32}$/.test(v)
}

/**
 * Keeps only the valid shapes from unknown data (e.g. parsed JSON).
 * Anything that isn't an array gives an empty board instead of an error.
 */
export function parseShapes(v: unknown): Shape[] {
  return Array.isArray(v) ? v.filter(isShape) : []
}
