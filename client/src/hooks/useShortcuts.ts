import { useEffect, useRef } from 'react'
import { COLORS, TOOLS, type Tool } from '../lib/tools'

interface ShortcutHandlers {
  onTool: (tool: Tool) => void
  onColor: (color: string) => void
  onDelete: () => void
  onEscape: () => void
  onSelectAll: () => void
  onUndo: () => void
  onRedo: () => void
  /** Move the selection by (dx, dy) px. */
  onNudge: (dx: number, dy: number) => void
}

/** True when the user is typing somewhere, so single-key shortcuts must stay quiet. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'
}

const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
}

/**
 * Global keyboard shortcuts. Tool and colour keys come from the TOOLS and
 * COLORS lists, the same ones the toolbar uses.
 */
export function useShortcuts(handlers: ShortcutHandlers) {
  // Keep the latest handlers in a ref so the listener is attached only once.
  const latest = useRef(handlers)
  useEffect(() => {
    latest.current = handlers
  })

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // While typing, the text box handles its own keys, including its own undo.
      if (isTyping(e.target)) return
      const h = latest.current
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()

      // Ctrl+Z undo, Ctrl+Shift+Z or Ctrl+Y redo (⌘ on Mac).
      if (mod && key === 'z') {
        e.preventDefault()
        if (e.shiftKey) h.onRedo()
        else h.onUndo()
        return
      }
      if (mod && key === 'y') {
        e.preventDefault()
        h.onRedo()
        return
      }

      if (mod && key === 'a') {
        e.preventDefault() // otherwise the browser selects all text on the page
        h.onSelectAll()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault() // Backspace can navigate back in some browsers
        h.onDelete()
        return
      }
      if (e.key === 'Escape') {
        h.onEscape()
        return
      }

      const arrow = ARROWS[e.key]
      if (arrow) {
        // Holding an arrow repeats, which is exactly what nudging wants.
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        h.onNudge(arrow[0] * step, arrow[1] * step)
        return
      }

      if (e.repeat) return

      const tool = TOOLS.find((t) => t.shortcut.toLowerCase() === e.key.toLowerCase())
      if (tool) {
        h.onTool(tool.id)
        return
      }

      const colorIndex = Number(e.key) - 1
      if (Number.isInteger(colorIndex) && colorIndex >= 0 && colorIndex < COLORS.length) {
        h.onColor(COLORS[colorIndex].value)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
