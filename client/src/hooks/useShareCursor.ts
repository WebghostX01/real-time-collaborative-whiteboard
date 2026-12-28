import { useEffect, type RefObject } from 'react'
import { toCanvasPoint } from '../lib/geometry'
import { sendCursor } from '../lib/live'

/**
 * Shares your pointer's position on the board with everyone else.
 *
 * It listens on the whole window, not just the canvas, so your cursor keeps
 * showing while you're over the toolbar or the avatars, which float above the
 * board. It's hidden when the pointer leaves the window, the tab is hidden,
 * or a finger lifts off a touch screen.
 */
export function useShareCursor(boardRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const share = (e: PointerEvent) => {
      const rect = boardRef.current?.getBoundingClientRect()
      if (rect) sendCursor(toCanvasPoint(e.clientX, e.clientY, rect))
    }
    const hide = () => sendCursor(null)
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') hide() // a finger that lifts has no position any more
    }
    // Leaving the window: the pointer moves "out" to nothing.
    const onPointerOut = (e: PointerEvent) => {
      if (e.relatedTarget === null) hide()
    }
    const onVisibility = () => {
      if (document.hidden) hide()
    }
    // Capture phase: runs before any button can stop the event, so the toolbar never hides your cursor.
    const listen = { capture: true, passive: true }

    window.addEventListener('pointermove', share, listen)
    window.addEventListener('pointerdown', share, listen)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', hide)
    window.addEventListener('blur', hide)
    window.addEventListener('pointerout', onPointerOut)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pointermove', share, listen)
      window.removeEventListener('pointerdown', share, listen)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', hide)
      window.removeEventListener('blur', hide)
      window.removeEventListener('pointerout', onPointerOut)
      document.removeEventListener('visibilitychange', onVisibility)
      hide() // leaving the board page
    }
  }, [boardRef])
}
