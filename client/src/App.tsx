import { useMemo, useReducer, useState } from 'react'
import type { Shape } from '@shared/types'
import { Canvas } from './components/Canvas'
import { Toolbar } from './components/Toolbar'
import { useShortcuts } from './hooks/useShortcuts'
import { geometryChanges } from './lib/resize'
import { COLORS, WIDTHS, type Tool } from './lib/tools'
import { boardReducer, initialBoardState } from './store/boardReducer'

// Fixed for now: real users arrive in Phase 3.
const USER_ID = 'local'

export default function App() {
  const [board, dispatch] = useReducer(boardReducer, initialBoardState)
  const [tool, setToolState] = useState<Tool>('pen')
  const [color, setColor] = useState<string>(COLORS[0].value)
  const [strokeWidth, setStrokeWidth] = useState<number>(WIDTHS[1].value)

  // Selection is local UI state: never saved, never sent to other users.
  const [rawSelectedIds, setSelectedIds] = useState<string[]>([])
  // Drop ids whose shapes no longer exist (deleted here, or by someone else in Phase 2).
  const selectedIds = useMemo(() => {
    const ids = new Set(board.shapes.map((s) => s.id))
    return rawSelectedIds.filter((id) => ids.has(id))
  }, [board.shapes, rawSelectedIds])

  function setTool(next: Tool) {
    setToolState(next)
    if (next !== 'select') setSelectedIds([]) // picking a drawing tool leaves select mode
  }

  /** One update per shape, so each move is a single change for undo and sync. */
  function moveShapes(ids: string[], dx: number, dy: number) {
    const updatedAt = Date.now()
    for (const id of ids) {
      const shape = board.shapes.find((s) => s.id === id)
      if (shape) dispatch({ type: 'shape:update', id, changes: { x: shape.x + dx, y: shape.y + dy }, updatedAt })
    }
  }

  /** Applies a finished resize: one update per shape, carrying only its geometry. */
  function resizeShapes(resized: Shape[]) {
    const updatedAt = Date.now()
    for (const shape of resized) {
      dispatch({ type: 'shape:update', id: shape.id, changes: geometryChanges(shape), updatedAt })
    }
  }

  useShortcuts({
    onTool: setTool,
    onColor: setColor,
    onDelete: () => {
      for (const id of selectedIds) dispatch({ type: 'shape:delete', id })
      setSelectedIds([])
    },
    onEscape: () => setSelectedIds([]),
    onSelectAll: () => {
      setToolState('select')
      setSelectedIds(board.shapes.map((s) => s.id))
    },
    onNudge: (dx, dy) => moveShapes(selectedIds, dx, dy),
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
      <Canvas
        shapes={board.shapes}
        tool={tool}
        color={color}
        strokeWidth={strokeWidth}
        userId={USER_ID}
        selectedIds={selectedIds}
        setSelectedIds={setSelectedIds}
        dispatch={dispatch}
        onMove={moveShapes}
        onResize={resizeShapes}
      />
    </main>
  )
}
