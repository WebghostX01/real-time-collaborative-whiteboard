// Who's on a board: shared so the client and the server agree on what a
// valid name and colour are.

import { LIMITS } from './limits.ts'

/** One person on a board, as everyone else sees them. */
export interface PresenceUser {
  /** The tab's user id, the same one stamped on their changes as `updatedBy`. */
  id: string
  name: string
  color: string
}

/**
 * Colours for people (not for shapes). All dark enough for white initials on
 * top, and different enough from each other to tell cursors apart.
 */
export const PRESENCE_COLORS = [
  '#e5484d', // red
  '#0090ff', // blue
  '#30a46c', // green
  '#8e4ec6', // violet
  '#f76b15', // orange
  '#d6409f', // pink
  '#12a594', // teal
  '#3e63dd', // indigo
] as const

/** A position on the board: [x, y], real numbers within the board's limits. */
export const isBoardPoint = (v: unknown): v is [number, number] =>
  Array.isArray(v) &&
  v.length === 2 &&
  v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= LIMITS.maxCoordinate)

export const isPresenceColor = (v: unknown): v is string =>
  typeof v === 'string' && (PRESENCE_COLORS as readonly string[]).includes(v)

/**
 * Tidies a display name: no control characters, no runs of spaces, no
 * leading or trailing space. Returns null if nothing usable is left or it's
 * too long, so the caller can refuse it.
 */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const name = v
    .replace(/\p{Cc}/gu, ' ') // control characters (newlines, tabs, escapes...) become spaces
    .replace(/\s+/g, ' ')
    .trim()
  return name.length > 0 && name.length <= LIMITS.maxNameLength ? name : null
}

/**
 * Picks a colour for someone joining a board. Their previous colour if
 * nobody else on the board has it (so a refresh doesn't change who's who),
 * otherwise the least-used colour, so nobody shares a colour while free ones remain.
 */
export function pickColor(taken: readonly string[], preferred?: unknown): string {
  if (isPresenceColor(preferred) && !taken.includes(preferred)) return preferred
  let best: string = PRESENCE_COLORS[0]
  let bestCount = Infinity
  for (const color of PRESENCE_COLORS) {
    const count = taken.filter((c) => c === color).length
    if (count < bestCount) {
      best = color
      bestCount = count
    }
  }
  return best
}

/** Up to two initials for an avatar: "Swift Otter" → "SO", "ada" → "A". */
export function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0].toUpperCase())
    .join('')
}
