import type { Shape } from '@shared/types'
import { parseShapes } from '@shared/validate'

/**
 * The version is part of the key: if the saved format ever changes, a new key
 * means old data is never read as the new format.
 */
const STORAGE_KEY = 'inkroom:board:v1'

/**
 * Loads the saved board. Saved data is outside our control (old versions,
 * manual edits, a half-written save), so every shape is checked, bad ones are
 * skipped, and anything unreadable gives an empty board instead of a crash.
 */
export function loadShapes(): Shape[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? parseShapes(JSON.parse(raw)) : []
  } catch {
    return []
  }
}

/** Saves the board. Storage can be full or blocked (private mode): warn, never crash. */
export function saveShapes(shapes: Shape[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(shapes))
  } catch (error) {
    console.warn('Inkroom: could not save the board locally.', error)
  }
}
