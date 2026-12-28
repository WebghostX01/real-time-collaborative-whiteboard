import { BrushCleaning, Redo2, Undo2 } from 'lucide-react'
import { MOD_KEY } from '../lib/platform'
import { Tooltip } from './Tooltip'

interface HistoryControlsProps {
  canUndo: boolean
  canRedo: boolean
  canClear: boolean
  onUndo: () => void
  onRedo: () => void
  onClear: () => void
}

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

/**
 * Undo, redo and clear, in their own small floating group: bottom-left on
 * desktop (out of the way of drawing), top-left on phones (the main toolbar
 * owns the bottom there).
 */
export function HistoryControls({ canUndo, canRedo, canClear, onUndo, onRedo, onClear }: HistoryControlsProps) {
  const buttons = [
    { label: 'Undo', shortcut: `${MOD_KEY}Z`, icon: Undo2, enabled: canUndo, onClick: onUndo },
    { label: 'Redo', shortcut: `${MOD_KEY}Shift+Z`, icon: Redo2, enabled: canRedo, onClick: onRedo },
    // A sweeping brush, not a bin: the bin means "delete the selection", and mixing them up wipes the board.
    { label: 'Clear board', icon: BrushCleaning, enabled: canClear, onClick: onClear },
  ]

  return (
    <div
      role="toolbar"
      aria-label="History"
      className="fixed top-4 left-4 z-10 flex items-center gap-1 rounded-2xl border border-line bg-surface/90 p-1.5 shadow-lg shadow-black/5 backdrop-blur-md sm:top-auto sm:bottom-4"
    >
      {buttons.map(({ label, shortcut, icon: Icon, enabled, onClick }, i) => (
        <span key={label} className="flex items-center">
          {/* A divider before Clear: it's a different kind of action. */}
          {i === 2 && <span aria-hidden className="mr-1 h-6 w-px bg-line" />}
          <button
            type="button"
            aria-label={label}
            aria-keyshortcuts={shortcut?.replace('⌘', 'Meta+').replace('Ctrl+', 'Control+')}
            disabled={!enabled}
            onClick={onClick}
            className={`group relative flex size-9 items-center justify-center rounded-xl text-muted transition-colors enabled:hover:bg-black/[0.04] enabled:hover:text-ink disabled:opacity-35 ${focusRing}`}
          >
            <Icon size={18} strokeWidth={2} />
            <Tooltip label={label} shortcut={shortcut} side="top" />
          </button>
        </span>
      ))}
    </div>
  )
}
