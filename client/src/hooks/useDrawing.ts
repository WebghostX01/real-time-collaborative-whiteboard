import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { PenShape, Point } from '@shared/types'
import { isFarEnough, toCanvasPoint } from '../lib/geometry'
import { createId } from '../lib/id'

interface DrawingOptions {
  color: string
  strokeWidth: number
  userId: string
  /** Called once per finished stroke, on pointer up. */
  onCommit: (shape: PenShape) => void
}

/** What we track while a stroke is in progress. */
interface ActiveStroke {
  pointerId: number
  /** The canvas box, measured once per stroke instead of on every move. */
  rect: DOMRect
  shape: PenShape
}

/**
 * The drawing loop:
 *   pointerdown -> start a draft stroke
 *   pointermove -> add points to the draft
 *   pointerup   -> commit the draft to the board
 *
 * The draft lives here, not on the board, so it never pollutes undo history
 * and is never sent to other users until it is finished.
 */
export function useDrawing({ color, strokeWidth, userId, onCommit }: DrawingOptions) {
  // State: drives re-rendering of the draft on screen.
  const [draft, setDraft] = useState<PenShape | null>(null)
  // Ref: the same stroke, readable instantly inside event handlers
  // (state updates only show up on the next render).
  const active = useRef<ActiveStroke | null>(null)

  /** Reads one pointer sample as a point relative to the stroke's origin. */
  function readPoint(e: PointerEvent, stroke: ActiveStroke): Point {
    const [cx, cy] = toCanvasPoint(e.clientX, e.clientY, stroke.rect)
    const x = cx - stroke.shape.x
    const y = cy - stroke.shape.y
    // Only a stylus reports real pressure. For mouse and touch we leave it out
    // and let the renderer simulate pressure from drawing speed.
    return e.pointerType === 'pen' ? [x, y, e.pressure] : [x, y]
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (active.current) return // already drawing (e.g. a second finger landed)
    if (e.pointerType === 'mouse' && e.button !== 0) return // left button only

    // Keep receiving this pointer's events even if it leaves the canvas.
    e.currentTarget.setPointerCapture(e.pointerId)

    const rect = e.currentTarget.getBoundingClientRect()
    const [x, y] = toCanvasPoint(e.clientX, e.clientY, rect)
    const stroke: ActiveStroke = {
      pointerId: e.pointerId,
      rect,
      shape: { id: createId(), type: 'pen', x, y, points: [], color, strokeWidth, updatedAt: Date.now(), updatedBy: userId },
    }
    stroke.shape.points = [readPoint(e.nativeEvent, stroke)]
    active.current = stroke
    setDraft(stroke.shape)
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const stroke = active.current
    if (!stroke || e.pointerId !== stroke.pointerId) return

    // The browser fires pointermove about once per frame, but fast input
    // devices report more often. getCoalescedEvents returns every sample
    // since the last event, so fast curves stay smooth instead of turning into corners.
    const native = e.nativeEvent
    const samples = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []

    const added: Point[] = []
    let last = stroke.shape.points[stroke.shape.points.length - 1]
    for (const sample of samples.length > 0 ? samples : [native]) {
      const point = readPoint(sample, stroke)
      if (isFarEnough(last, point)) {
        added.push(point)
        last = point
      }
    }
    if (added.length === 0) return

    // New object and new array: never mutate what React is rendering.
    stroke.shape = { ...stroke.shape, points: [...stroke.shape.points, ...added] }
    setDraft(stroke.shape)
  }

  /** Pointer up, or the browser cancelled the pointer: commit what was drawn. */
  function finishStroke(e: ReactPointerEvent<SVGSVGElement>) {
    const stroke = active.current
    if (!stroke || e.pointerId !== stroke.pointerId) return

    active.current = null
    setDraft(null)
    onCommit({ ...stroke.shape, updatedAt: Date.now() })
  }

  return {
    draft,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finishStroke,
      onPointerCancel: finishStroke,
    },
  }
}
