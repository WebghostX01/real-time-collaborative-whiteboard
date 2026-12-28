import { useCallback, useMemo, useState } from 'react'
import type { Shape } from '@shared/types'
import { Canvas } from './components/Canvas'
import { HistoryControls } from './components/HistoryControls'
import { Toast, type ToastData } from './components/Toast'
import { Toolbar } from './components/Toolbar'
import { useBoard } from './hooks/useBoard'
import { useShortcuts } from './hooks/useShortcuts'
import { geometryChanges } from './lib/resize'
import { COLORS, WIDTHS, type Tool } from './lib/tools'
import type { BoardAction } from './store/boardReducer'

// Fixed for now: real users arrive in Phase 3.
const USER_ID = 'local'

export default function App() {
  const board = useBoard()
  const { shapes } = board

  const [tool, setToolState] = useState<Tool>('select')
  const [color, setColor] = useState<string>(COLORS[0].value)
  const [strokeWidth, setStrokeWidth] = useState<number>(WIDTHS[1].value)
  const [toast, setToast] = useState<ToastData | null>(null)
  const closeToast = useCallback(() => setToast(null), [])

  // Any other change closes the "Board cleared · Undo" toast, so its Undo
  // button can only ever mean "undo the clear".
  const { apply: applyToBoard, undo: undoBoard, redo: redoBoard } = board
  const apply = useCallback(
    (actions: BoardAction[], mergeKey?: string) => {
      setToast(null)
      applyToBoard(actions, mergeKey)
    },
    [applyToBoard],
  )
  const undo = useCallback(() => {
    setToast(null)
    undoBoard()
  }, [undoBoard])
  const redo = useCallback(() => {
    setToast(null)
    redoBoard()
  }, [redoBoard])

  // Selection is local UI state: never saved, never sent to other users.
  const [rawSelectedIds, setSelectedIds] = useState<string[]>([])
  // Drop ids whose shapes no longer exist (deleted, undone, or removed by someone else in Phase 2).
  const selectedIds = useMemo(() => {
    const ids = new Set(shapes.map((s) => s.id))
    return rawSelectedIds.filter((id) => ids.has(id))
  }, [shapes, rawSelectedIds])

  function setTool(next: Tool) {
    setToolState(next)
    if (next !== 'select') setSelectedIds([]) // picking a drawing tool leaves select mode
  }

  /** Moves shapes as ONE undo step. `mergeKey` lets quick repeated nudges merge into one step too. */
  function moveShapes(ids: string[], dx: number, dy: number, mergeKey?: string) {
    const updatedAt = Date.now()
    const actions: BoardAction[] = []
    for (const id of ids) {
      const shape = shapes.find((s) => s.id === id)
      if (shape) actions.push({ type: 'shape:update', id, changes: { x: shape.x + dx, y: shape.y + dy }, updatedAt })
    }
    apply(actions, mergeKey)
  }

  /** Applies a finished resize as one undo step, each update carrying only geometry. */
  function resizeShapes(resized: Shape[]) {
    const updatedAt = Date.now()
    apply(resized.map((shape) => ({ type: 'shape:update', id: shape.id, changes: geometryChanges(shape), updatedAt })))
  }

  /** Clearing is safe thanks to undo, so there's no "Are you sure?" dialog: just a way back. */
  function clearBoard() {
    if (shapes.length === 0) return
    apply([{ type: 'board:clear' }]) // closes any old toast first...
    setSelectedIds([])
    setToast({ id: Date.now(), message: 'Board cleared', action: { label: 'Undo', onClick: undo } }) // ...then shows this one
  }

  useShortcuts({
    onTool: setTool,
    onColor: setColor,
    onDelete: () => {
      apply(selectedIds.map((id) => ({ type: 'shape:delete', id })))
      setSelectedIds([])
    },
    onEscape: () => setSelectedIds([]),
    onSelectAll: () => {
      setToolState('select')
      setSelectedIds(shapes.map((s) => s.id))
    },
    // Holding an arrow fires many nudges: merge those on the same selection into one undo step.
    onNudge: (dx, dy) => moveShapes(selectedIds, dx, dy, `nudge:${[...selectedIds].sort().join(',')}`),
    onUndo: undo,
    onRedo: redo,
  })

  return (
    <main className="h-full">
      <Toolbar
        tool={tool}
        color={color}
        strokeWidth={strokeWidth}
        onTool={setTool}
        onColor={setColor}
        onWidth={setStrokeWidth}
      />
      <HistoryControls
        canUndo={board.canUndo}
        canRedo={board.canRedo}
        canClear={shapes.length > 0}
        onUndo={undo}
        onRedo={redo}
        onClear={clearBoard}
      />
      <Canvas
        shapes={shapes}
        tool={tool}
        color={color}
        strokeWidth={strokeWidth}
        userId={USER_ID}
        selectedIds={selectedIds}
        setSelectedIds={setSelectedIds}
        apply={apply}
        onMove={moveShapes}
        onResize={resizeShapes}
      />
      <Toast toast={toast} onClose={closeToast} />
    </main>
  )
}
