import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { BoxShape, LineShape, PenShape, Point, Shape } from '@shared/types'
import { dragBox, dragLine, isFarEnough, isTooSmall, toCanvasPoint, type Modifiers } from '../lib/geometry'
import { LIMITS } from '@shared/limits'
import { now } from '../lib/clock'
import { createId } from '../lib/id'
import { isDragTool, type DragTool, type Tool } from '../lib/tools'

interface DrawingOptions {
  tool: Tool
  color: string
  strokeWidth: number
  userId: string
  /** Called once per finished shape. */
  onCommit: (shape: Shape) => void
  /** Text tool: the user clicked at (x, y) to start typing. */
  onTextStart: (x: number, y: number) => void
  /** While true (e.g. a text box is open), clicks on the canvas start nothing. */
  disabled?: boolean
}

type Vec = [number, number]

/** Fields every new shape gets, whatever its type. */
type ShapeBase = Pick<Shape, 'id' | 'color' | 'strokeWidth' | 'updatedAt' | 'updatedBy'>

/** What we track while the pointer is down. */
type ActiveDraw =
  | { kind: 'pen'; pointerId: number; rect: DOMRect; shape: PenShape }
  | { kind: 'drag'; pointerId: number; rect: DOMRect; tool: DragTool; base: ShapeBase; start: Vec; end: Vec; mods: Modifiers }

/** Builds the rect, ellipse or line for a drag in progress. */
function dragShape(a: Extract<ActiveDraw, { kind: 'drag' }>): BoxShape | LineShape {
  if (a.tool === 'line') return { ...a.base, type: 'line', ...dragLine(a.start, a.end, a.mods) }
  return { ...a.base, type: a.tool, ...dragBox(a.start, a.end, a.mods) }
}

const modsOf = (e: { shiftKey: boolean; altKey: boolean }): Modifiers => ({ shift: e.shiftKey, alt: e.altKey })

/**
 * The drawing loop for every tool:
 *   pointerdown -> start a draft
 *   pointermove -> update the draft
 *   pointerup   -> commit the draft to the board
 *
 * The draft lives here, not on the board, so it never pollutes undo history
 * and is never sent to other users until it is finished.
 */
export function useDrawing({ tool, color, strokeWidth, userId, onCommit, onTextStart, disabled }: DrawingOptions) {
  // State: drives re-rendering of the draft on screen.
  const [draft, setDraft] = useState<Shape | null>(null)
  // Ref: the same in-progress drawing, readable instantly inside event handlers.
  const active = useRef<ActiveDraw | null>(null)

  /** Reads one pointer sample as a pen point relative to the stroke's origin. */
  function readPenPoint(e: PointerEvent, a: Extract<ActiveDraw, { kind: 'pen' }>): Point {
    const [cx, cy] = toCanvasPoint(e.clientX, e.clientY, a.rect)
    const x = cx - a.shape.x
    const y = cy - a.shape.y
    // Only a stylus reports real pressure; for mouse and touch the renderer simulates it.
    return e.pointerType === 'pen' ? [x, y, e.pressure] : [x, y]
  }

  // Shift/Alt pressed or released mid-drag should update the shape right away,
  // without waiting for the pointer to move. Escape cancels the drawing.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const a = active.current
      if (!a) return
      if (e.type === 'keydown' && e.key === 'Escape') {
        active.current = null
        setDraft(null)
        return
      }
      if (a.kind === 'drag' && (e.key === 'Shift' || e.key === 'Alt')) {
        e.preventDefault() // stops Alt from focusing the browser menu
        a.mods = modsOf(e)
        setDraft(dragShape(a))
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
    }
  }, [])

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (tool === 'select' || disabled || active.current) return // not drawing, busy, or a second finger landed
    if (e.pointerType === 'mouse' && e.button !== 0) return // left button only

    const rect = e.currentTarget.getBoundingClientRect()
    const [x, y] = toCanvasPoint(e.clientX, e.clientY, rect)

    if (tool === 'text') {
      // preventDefault keeps the browser from moving focus back to the page,
      // which would instantly close the text box we're about to open.
      e.preventDefault()
      onTextStart(x, y)
      return
    }

    // Keep receiving this pointer's events even if it leaves the canvas.
    e.currentTarget.setPointerCapture(e.pointerId)
    const base: ShapeBase = { id: createId(), color, strokeWidth, updatedAt: now(), updatedBy: userId }

    if (isDragTool(tool)) {
      const a: ActiveDraw = { kind: 'drag', pointerId: e.pointerId, rect, tool, base, start: [x, y], end: [x, y], mods: modsOf(e) }
      active.current = a
      setDraft(dragShape(a))
      return
    }

    const a: ActiveDraw = { kind: 'pen', pointerId: e.pointerId, rect, shape: { ...base, type: 'pen', x, y, points: [] } }
    a.shape.points = [readPenPoint(e.nativeEvent, a)]
    active.current = a
    setDraft(a.shape)
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const a = active.current
    if (!a || e.pointerId !== a.pointerId) return

    if (a.kind === 'drag') {
      a.end = toCanvasPoint(e.clientX, e.clientY, a.rect)
      a.mods = modsOf(e)
      setDraft(dragShape(a))
      return
    }

    // The browser fires pointermove about once per frame, but fast input
    // devices report more often. getCoalescedEvents returns every sample
    // since the last event, so fast curves stay smooth instead of turning into corners.
    const native = e.nativeEvent
    const samples = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []

    const added: Point[] = []
    let last = a.shape.points[a.shape.points.length - 1]
    for (const sample of samples.length > 0 ? samples : [native]) {
      const point = readPenPoint(sample, a)
      if (isFarEnough(last, point)) {
        added.push(point)
        last = point
      }
    }
    if (added.length === 0) return

    // New arrays and objects: never mutate what React is rendering.
    let points = [...a.shape.points, ...added]

    // A stroke may only have so many points (the server refuses more). Rather
    // than stop drawing, commit what we have and carry on in a new stroke that
    // starts exactly where this one ends, so the ink has no gap.
    while (points.length > LIMITS.maxPenPoints) {
      const head = points.slice(0, LIMITS.maxPenPoints)
      onCommit({ ...a.shape, points: head, updatedAt: now() })
      const [lx, ly] = head[head.length - 1]
      const rest = points.slice(LIMITS.maxPenPoints - 1).map(([px, py, pressure]): Point =>
        pressure === undefined ? [px - lx, py - ly] : [px - lx, py - ly, pressure],
      )
      a.shape = { ...a.shape, id: createId(), x: a.shape.x + lx, y: a.shape.y + ly, points: [] }
      points = rest
    }

    a.shape = { ...a.shape, points }
    setDraft(a.shape)
  }

  /** Pointer up, or the browser cancelled the pointer: commit what was drawn. */
  function finish(e: ReactPointerEvent<SVGSVGElement>) {
    const a = active.current
    if (!a || e.pointerId !== a.pointerId) return

    active.current = null
    setDraft(null)

    if (a.kind === 'pen') {
      onCommit({ ...a.shape, updatedAt: now() })
      return
    }
    const shape = dragShape(a)
    if (isTooSmall(shape)) return // a click, not a drag: don't leave an invisible shape behind
    onCommit({ ...shape, updatedAt: now() })
  }

  return {
    draft,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finish,
      onPointerCancel: finish,
    },
  }
}
