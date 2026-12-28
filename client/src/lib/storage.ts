import type { Shape } from '@shared/types'
import { parseShapes } from '@shared/validate'

/**
 * One saved copy per board. The version is part of the key: if the saved
 * format ever changes, a new key means old data is never read as the new format.
 *
 * Since Phase 2 the server holds the real board; this copy just lets a board
 * appear instantly while connecting, before the server's version arrives.
 */
const keyFor = (boardId: string) => `inkroom:board:v1:${boardId}`

/**
 * Loads a saved board. Saved data is outside our control (old versions,
 * manual edits, a half-written save), so every shape is checked, bad ones are
 * skipped, and anything unreadable gives an empty board instead of a crash.
 */
export function loadShapes(boardId: string): Shape[] {
  try {
    const raw = localStorage.getItem(keyFor(boardId))
    return raw ? parseShapes(JSON.parse(raw)) : []
  } catch {
    return []
  }
}

/** Saves a board. Storage can be full or blocked (private mode): warn, never crash. */
export function saveShapes(boardId: string, shapes: Shape[]): void {
  try {
    localStorage.setItem(keyFor(boardId), JSON.stringify(shapes))
  } catch (error) {
    console.warn('Inkroom: could not save the board locally.', error)
  }
}
