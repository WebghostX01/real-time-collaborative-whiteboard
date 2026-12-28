import { Trash2 } from 'lucide-react'
import { actionBarPosition } from '../lib/actionBar'
import type { Box } from '../lib/geometry'
import { Tooltip } from './Tooltip'

interface SelectionActionsProps {
  /** The selection outline, in canvas coordinates. */
  box: Box
  /** The canvas's size, to keep the bar on screen. */
  view: { width: number; height: number }
  count: number
  onDelete: () => void
}

/** Fixed size, so the bar's position can be worked out before it's drawn. */
const BAR = { width: 96, height: 44 }

/**
 * A small action bar that floats next to the selection. It gives touch
 * screens (which have no Delete key) a way to delete, and leaves room for
 * more actions like Duplicate later.
 */
export function SelectionActions({ box, view, count, onDelete }: SelectionActionsProps) {
  const { x, y } = actionBarPosition(box, view, BAR)

  return (
    <div
      role="toolbar"
      aria-label="Selection actions"
      className="absolute z-10 flex animate-[toast-in_150ms_ease-out] items-center justify-center rounded-xl border border-line bg-surface/95 p-1 shadow-lg shadow-black/5 backdrop-blur-md"
      style={{ left: x, top: y, width: BAR.width, height: BAR.height }}
    >
      <button
        type="button"
        onClick={onDelete}
        aria-label={count > 1 ? `Delete ${count} shapes` : 'Delete shape'}
        aria-keyshortcuts="Delete"
        className="group relative flex h-full w-full items-center justify-center gap-1.5 rounded-lg text-sm font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-500"
      >
        <Trash2 size={16} strokeWidth={2} />
        Delete
        <Tooltip label={count > 1 ? `Delete ${count} shapes` : 'Delete'} shortcut="Del" side="top" />
      </button>
    </div>
  )
}
