import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Shape, TextShape } from '@shared/types'
import { dragBox, toCanvasPoint, type Box } from '../lib/geometry'
import { containsBox, getBounds, shapeAtPoint } from '../lib/hitTest'

interface SelectOptions {
  shapes: Shape[]
  selectedIds: string[]
  setSelectedIds: (ids: string[]) => void
  /** Called once on release with how far the selection was dragged. */
  onMove: (ids: string[], dx: number, dy: number) => void
  /** Double-click or double-tap on a text shape. */
  onEditText: (shape: TextShape) => void
  disabled?: boolean
}

type Vec = [number, number]

/** What we track while the pointer is down. */
type Interaction =
  | { kind: 'move'; pointerId: number; rect: DOMRect; start: Vec; moved: boolean; clickedId: string; wasSelected: boolean }
  | { kind: 'marquee'; pointerId: number; rect: DOMRect; start: Vec; base: string[] }

/** A press that travels less than this (px) is a click, not a drag. */
const DRAG_THRESHOLD = 3
/** Two presses on the same shape within this time (ms) count as a double-click. */
const DOUBLE_TAP_MS = 350

/** Fingers are less precise than a mouse, so give them a bigger grab area. */
const toleranceFor = (pointerType: string) => (pointerType === 'touch' ? 10 : 4)

/**
 * The select tool:
 *   press a shape       -> select it (Shift: add/remove) and drag to move
 *   press empty space   -> drag a selection box
 *   double-press text   -> edit it
 *
 * While dragging, shapes are only offset on screen (`dragOffset`). The board
 * changes once, on release, with one update per shape: clean for undo, and
 * one small message per shape over the network later.
 */
export function useSelectTool({ shapes, selectedIds, setSelectedIds, onMove, onEditText, disabled }: SelectOptions) {
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [dragOffset, setDragOffset] = useState<Vec | null>(null)
  const [marquee, setMarquee] = useState<Box | null>(null)

  const interaction = useRef<Interaction | null>(null)
  const lastPress = useRef<{ id: string; time: number } | null>(null)

  /** Ends whatever is in progress without applying it. */
  function cancel() {
    interaction.current = null
    setDragOffset(null)
    setMarquee(null)
  }

  // Escape mid-drag puts everything back where it was.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && interaction.current) cancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (disabled || interaction.current) return
    if (e.pointerType === 'mouse' && e.button !== 0) return

    const rect = e.currentTarget.getBoundingClientRect()
    const p = toCanvasPoint(e.clientX, e.clientY, rect)
    const hit = shapeAtPoint(shapes, p, toleranceFor(e.pointerType))

    if (!hit) {
      // Empty space: start a selection box. Shift keeps what's already selected.
      const base = e.shiftKey ? selectedIds : []
      setSelectedIds(base)
      e.currentTarget.setPointerCapture(e.pointerId)
      interaction.current = { kind: 'marquee', pointerId: e.pointerId, rect, start: p, base }
      lastPress.current = null
      return
    }

    // Double press on text: edit it.
    const now = performance.now()
    const prev = lastPress.current
    lastPress.current = { id: hit.id, time: now }
    if (hit.type === 'text' && prev?.id === hit.id && now - prev.time < DOUBLE_TAP_MS) {
      e.preventDefault() // keep focus off the page so the editor can take it
      lastPress.current = null
      onEditText(hit)
      return
    }

    const wasSelected = selectedIds.includes(hit.id)
    if (e.shiftKey) {
      // Shift toggles this one shape in or out of the selection.
      const next = wasSelected ? selectedIds.filter((id) => id !== hit.id) : [...selectedIds, hit.id]
      setSelectedIds(next)
      if (wasSelected) return // just removed it: nothing to drag
    } else if (!wasSelected) {
      setSelectedIds([hit.id])
    }

    e.currentTarget.setPointerCapture(e.pointerId)
    interaction.current = { kind: 'move', pointerId: e.pointerId, rect, start: p, moved: false, clickedId: hit.id, wasSelected }
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const act = interaction.current

    if (!act) {
      // Hover outline: mouse and stylus only, touch has no hover.
      if (e.pointerType === 'touch' || disabled) return
      const p = toCanvasPoint(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      const id = shapeAtPoint(shapes, p, toleranceFor(e.pointerType))?.id ?? null
      if (id !== hoverId) setHoverId(id)
      return
    }
    if (e.pointerId !== act.pointerId) return

    const p = toCanvasPoint(e.clientX, e.clientY, act.rect)

    if (act.kind === 'move') {
      const dx = p[0] - act.start[0]
      const dy = p[1] - act.start[1]
      // Ignore tiny jitter so a click never nudges a shape by a pixel.
      if (!act.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      act.moved = true
      setDragOffset([dx, dy])
      return
    }

    // Selection box: everything fully inside it, plus what Shift kept.
    const box = dragBox(act.start, p, { shift: false, alt: false })
    setMarquee(box)
    const inside = shapes.filter((s) => containsBox(box, getBounds(s))).map((s) => s.id)
    setSelectedIds([...new Set([...act.base, ...inside])])
  }

  function onPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    const act = interaction.current
    if (!act || e.pointerId !== act.pointerId) return
    interaction.current = null

    if (act.kind === 'marquee') {
      setMarquee(null)
      return
    }

    if (act.moved && dragOffset) {
      onMove(selectedIds, dragOffset[0], dragOffset[1])
    } else if (!act.moved && act.wasSelected && !e.shiftKey && selectedIds.length > 1) {
      // A plain click (no drag) on one shape of a group selects just that shape.
      setSelectedIds([act.clickedId])
    }
    setDragOffset(null)
  }

  return {
    // No hover outline while dragging something.
    hoverId: dragOffset || marquee ? null : hoverId,
    dragOffset,
    marquee,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: cancel,
      onPointerLeave: () => setHoverId(null),
    },
  }
}
