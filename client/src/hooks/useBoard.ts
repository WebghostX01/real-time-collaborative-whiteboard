import { useCallback, useEffect, useReducer, useRef } from 'react'
import type { Shape } from '@shared/types'
import { loadShapes, saveShapes } from '../lib/storage'
import type { BoardAction } from '../store/boardReducer'
import { historyReducer, initialHistory } from '../store/history'

/** Wait this long (ms) after the last change before saving, so a burst of changes is one write. */
const SAVE_DELAY_MS = 300

/**
 * One board: its shapes, undo history, outbox and local copy.
 * Every local change goes through `apply`, so every change is undoable and gets sent.
 */
export function useBoard(boardId: string) {
  // Lazy initial state: read the local copy once, not on every render.
  const [state, dispatch] = useReducer(historyReducer, boardId, (id) => initialHistory(loadShapes(id)))
  const shapes = state.board.shapes

  // Save shortly after changes stop.
  const latest = useRef(shapes)
  useEffect(() => {
    latest.current = shapes
    const timer = setTimeout(() => saveShapes(boardId, shapes), SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [boardId, shapes])

  // Closing or reloading the tab inside that delay would lose the last change: save right away.
  useEffect(() => {
    const flush = () => saveShapes(boardId, latest.current)
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [boardId])

  /** Applies local changes as ONE undo step. `mergeKey` merges quick repeats (e.g. nudges) into one step. */
  const apply = useCallback((actions: BoardAction[], mergeKey?: string) => {
    if (actions.length > 0) dispatch({ type: 'apply', actions, mergeKey, time: Date.now() })
  }, [])

  const undo = useCallback(() => dispatch({ type: 'undo', time: Date.now() }), [])
  const redo = useCallback(() => dispatch({ type: 'redo', time: Date.now() }), [])

  /** A change from another user: applied without touching your undo history, and never sent back. */
  const applyRemote = useCallback((action: BoardAction) => dispatch({ type: 'remote', action }), [])

  /** The server's full board (on join or reconnect) replaces ours. */
  const reset = useCallback((next: Shape[]) => dispatch({ type: 'reset', shapes: next }), [])

  return {
    shapes,
    outbox: state.outbox,
    apply,
    undo,
    redo,
    applyRemote,
    reset,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  }
}
