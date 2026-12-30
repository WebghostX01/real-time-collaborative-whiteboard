import { useCallback, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import type { Shape } from '@shared/types'
import { isBoardId } from '@shared/validate'
import { Canvas } from '../components/Canvas'
import { AvatarRow } from '../components/AvatarRow'
import { BoardTitle } from '../components/BoardTitle'
import { ShareMenu } from '../components/ShareMenu'
import { HistoryControls } from '../components/HistoryControls'
import { SaveStatus } from '../components/SaveStatus'
import { Toast, type ToastData } from '../components/Toast'
import { Toolbar } from '../components/Toolbar'
import { useBoard } from '../hooks/useBoard'
import { useBoardSync } from '../hooks/useBoardSync'
import { useBoardTitle } from '../hooks/useBoardTitle'
import { usePresence } from '../hooks/usePresence'
import { useShareSelection } from '../hooks/useShareSelection'
import { useShortcuts } from '../hooks/useShortcuts'
import { now } from '../lib/clock'
import { geometryChanges } from '../lib/resize'
import { COLORS, WIDTHS, type Tool } from '../lib/tools'
import { getUserId } from '../lib/user'
import type { BoardAction } from '../store/boardReducer'
import { NotFound } from './NotFound'

/** Route: /board/:boardId. A malformed id gets the not-found page instead of a board. */
export function BoardPage() {
  const { boardId } = useParams()
  if (!isBoardId(boardId)) return <NotFound />
  // `key`: switching boards remounts everything, so no state leaks from one board to the next.
  return <Board key={boardId} boardId={boardId} />
}

function Board({ boardId }: { boardId: string }) {
  const [userId] = useState(getUserId)
  const board = useBoard(boardId, userId)
  const { shapes } = board
  // Before useBoardSync, so the presence listener is in place before the board is joined.
  const presence = usePresence(userId)
  const boardTitle = useBoardTitle(boardId)
  const { status, saveState } = useBoardSync({ boardId, userId, outbox: board.outbox, applyRemote: board.applyRemote, reset: board.reset })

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
    const updatedAt = now()
    const actions: BoardAction[] = []
    for (const id of ids) {
      const shape = shapes.find((s) => s.id === id)
      if (shape) actions.push({ type: 'shape:update', id, changes: { x: shape.x + dx, y: shape.y + dy }, updatedAt, updatedBy: userId })
    }
    apply(actions, mergeKey)
  }

  /** Applies a finished resize as one undo step, each update carrying only geometry. */
  function resizeShapes(resized: Shape[]) {
    const updatedAt = now()
    apply(resized.map((shape) => ({ type: 'shape:update', id: shape.id, changes: geometryChanges(shape), updatedAt, updatedBy: userId })))
  }

  /** Clearing is safe thanks to undo, so there's no "Are you sure?" dialog: just a way back. */
  function clearBoard() {
    if (shapes.length === 0) return
    apply([{ type: 'board:clear' }]) // closes any old toast first...
    setSelectedIds([])
    setToast({ id: Date.now(), message: 'Board cleared', action: { label: 'Undo', onClick: undo } }) // ...then shows this one
  }

  /** Deletes just the selected shapes, as one undo step. Used by the Delete key and the Delete button. */
  function deleteSelected() {
    apply(selectedIds.map((id) => ({ type: 'shape:delete', id })))
    setSelectedIds([])
  }

  useShareSelection(selectedIds, presence.users)

  useShortcuts({
    onTool: setTool,
    onColor: setColor,
    onDelete: deleteSelected,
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
        userId={userId}
        people={status === 'connected' ? presence.users : []}
        selectedIds={selectedIds}
        setSelectedIds={setSelectedIds}
        apply={apply}
        onMove={moveShapes}
        onResize={resizeShapes}
        onDeleteSelected={deleteSelected}
      />
      <Toast toast={toast} onClose={closeToast} />
      <AvatarRow
        users={presence.users}
        // Until the server has assigned a colour, show yourself in neutral grey.
        self={{ id: userId, name: presence.name, color: presence.color ?? '#71717a' }}
        status={status}
        onRename={presence.rename}
      >
        <ShareMenu title={boardTitle.title} />
      </AvatarRow>

      {/* Way home, desktop only: on phones the top-left belongs to undo/redo. */}
      <div className="fixed top-5 left-5 z-10 hidden items-center gap-3 sm:flex">
        <Link
          to="/"
          className="rounded-lg px-2 py-1 text-sm font-semibold tracking-tight text-ink/70 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          Inkroom
        </Link>
        <span aria-hidden className="-mx-2 text-line">/</span>
        <BoardTitle title={boardTitle.title} onRename={boardTitle.rename} />
        <SaveStatus state={saveState} connection={status} />
      </div>
    </main>
  )
}
