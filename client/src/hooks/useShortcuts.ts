import { useEffect, useRef } from 'react'
import { COLORS, TOOLS, type Tool } from '../lib/tools'

interface ShortcutHandlers {
  onTool: (tool: Tool) => void
  onColor: (color: string) => void
}

/** True when the user is typing somewhere, so single-key shortcuts must stay quiet. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'
}

/**
 * Global single-key shortcuts: tool letters (P, R, E, L, T) and 1–7 for colours.
 * The keys come from the TOOLS and COLORS lists, the same ones the toolbar uses.
 */
export function useShortcuts(handlers: ShortcutHandlers) {
  // Keep the latest handlers in a ref so the listener is attached only once.
  const latest = useRef(handlers)
  useEffect(() => {
    latest.current = handlers
  })

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTyping(e.target)) return

      const tool = TOOLS.find((t) => t.shortcut.toLowerCase() === e.key.toLowerCase())
      if (tool) {
        latest.current.onTool(tool.id)
        return
      }

      const colorIndex = Number(e.key) - 1
      if (Number.isInteger(colorIndex) && colorIndex >= 0 && colorIndex < COLORS.length) {
        latest.current.onColor(COLORS[colorIndex].value)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
