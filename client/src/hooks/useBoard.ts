import { useCallback, useEffect, useReducer, useRef } from 'react'
import { loadShapes, saveShapes } from '../lib/storage'
import type { BoardAction } from '../store/boardReducer'
import { historyReducer, initialHistory } from '../store/history'

/** Wait this long (ms) after the last change before saving, so a burst of changes is one write. */
const SAVE_DELAY_MS = 300

/**
 * The board, its undo history and local saving, in one place.
 * Every local change goes through `apply`, so every change is undoable.
 */
export function useBoard() {
  // Lazy initial state: read localStorage once, not on every render.
  const [state, dispatch] = useReducer(historyReducer, undefined, () => initialHistory(loadShapes()))
  const shapes = state.board.shapes

  // Save shortly after changes stop.
  const latest = useRef(shapes)
  useEffect(() => {
    latest.current = shapes
    const timer = setTimeout(() => saveShapes(shapes), SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [shapes])

  // Closing or reloading the tab inside that delay would lose the last change: save right away.
  useEffect(() => {
    const flush = () => saveShapes(latest.current)
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [])

  /** Applies local changes as ONE undo step. `mergeKey` merges quick repeats (e.g. nudges) into one step. */
  const apply = useCallback((actions: BoardAction[], mergeKey?: string) => {
    if (actions.length > 0) dispatch({ type: 'apply', actions, mergeKey, time: Date.now() })
  }, [])

  const undo = useCallback(() => dispatch({ type: 'undo', time: Date.now() }), [])
  const redo = useCallback(() => dispatch({ type: 'redo', time: Date.now() }), [])

  /** For Phase 2: a change from another user, applied without touching your undo history. */
  const applyRemote = useCallback((action: BoardAction) => dispatch({ type: 'remote', action }), [])

  return {
    shapes,
    apply,
    undo,
    redo,
    applyRemote,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  }
}
