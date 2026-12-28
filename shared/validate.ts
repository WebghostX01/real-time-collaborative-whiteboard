// Checks that unknown data really is a shape before we use it.
// The client uses this for saved boards; the server will use it for every
// incoming event, because a payload must never be trusted blindly.

import type { Point, Shape } from './types.ts'

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isString = (v: unknown): v is string => typeof v === 'string'

function isPoint(v: unknown): v is Point {
  return Array.isArray(v) && (v.length === 2 || v.length === 3) && v.every(isNumber)
}

/** True when `v` is a complete, well-formed shape of a known type. */
export function isShape(v: unknown): v is Shape {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>

  // Fields every shape has.
  if (!isString(s.id) || s.id === '') return false
  if (!isNumber(s.x) || !isNumber(s.y)) return false
  if (!isString(s.color) || !isNumber(s.strokeWidth) || s.strokeWidth <= 0) return false
  if (!isNumber(s.updatedAt) || !isString(s.updatedBy)) return false

  // Fields that depend on the type.
  switch (s.type) {
    case 'pen':
      return Array.isArray(s.points) && s.points.length > 0 && s.points.every(isPoint)
    case 'rect':
    case 'ellipse':
      return isNumber(s.width) && isNumber(s.height) && s.width >= 0 && s.height >= 0
    case 'line':
      return isNumber(s.width) && isNumber(s.height) // negative is fine: it's the direction
    case 'text':
      return isString(s.text) && isNumber(s.fontSize) && s.fontSize > 0 && isNumber(s.width) && isNumber(s.height)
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
