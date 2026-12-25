import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { LineShape, Shape, TextShape } from '@shared/types'
import { dragBox, toCanvasPoint, type Box, type Modifiers } from '../lib/geometry'
import { containsBox, getBounds, shapeAtPoint } from '../lib/hitTest'
import {
  HANDLE_CURSORS,
  handleAtPoint,
  handlesFor,
  lineEnds,
  moveLineEnd,
  resizeShape,
  resizeTransform,
  selectionBox,
  type Handle,
  type LineEnd,
} from '../lib/resize'

interface SelectOptions {
  shapes: Shape[]
  selectedIds: string[]
  setSelectedIds: (ids: string[]) => void
  /** Called once on release with how far the selection was dragged. */
  onMove: (ids: string[], dx: number, dy: number) => void
  /** Called once on release with the resized shapes. */
  onResize: (shapes: Shape[]) => void
  /** Double-click or double-tap on a text shape. */
  onEditText: (shape: TextShape) => void
  disabled?: boolean
}

type Vec = [number, number]

/** What we track while the pointer is down. */
type Interaction =
  | { kind: 'move'; pointerId: number; rect: DOMRect; start: Vec; moved: boolean; clickedId: string; wasSelected: boolean }
  | { kind: 'marquee'; pointerId: number; rect: DOMRect; start: Vec; base: string[] }
  | {
      kind: 'resize'
      pointerId: number
      rect: DOMRect
      start: Vec
      last: Vec
      handle: Handle
      box: Box
      originals: Shape[]
      mods: Modifiers
      lockAspect: boolean
    }
  | { kind: 'lineEnd'; pointerId: number; rect: DOMRect; end: LineEnd; original: LineShape; last: Vec; shift: boolean }

/** A press that travels less than this (px) is a click, not a drag. */
const DRAG_THRESHOLD = 3
/** Two presses on the same shape within this time (ms) count as a double-click. */
const DOUBLE_TAP_MS = 350

/** Fingers are less precise than a mouse, so give them bigger grab areas. */
const shapeTolerance = (pointerType: string) => (pointerType === 'touch' ? 10 : 4)
const handleRadius = (pointerType: string) => (pointerType === 'touch' ? 14 : 7)

const modsOf = (e: { shiftKey: boolean; altKey: boolean }): Modifiers => ({ shift: e.shiftKey, alt: e.altKey })

/** The resized shapes for a resize or line-end drag in progress. */
function previewOf(a: Extract<Interaction, { kind: 'resize' | 'lineEnd' }>): Shape[] {
  if (a.kind === 'lineEnd') return [moveLineEnd(a.original, a.end, a.last, a.shift)]
  const t = resizeTransform(a.box, a.handle, [a.last[0] - a.start[0], a.last[1] - a.start[1]], a.mods, a.lockAspect)
  return a.originals.map((s) => resizeShape(s, t))
}

/**
 * The select tool:
 *   press a handle      -> resize (Shift: keep proportions, Alt: from centre)
 *   press a shape       -> select it (Shift: add/remove) and drag to move
 *   press empty space   -> drag a selection box
 *   double-press text   -> edit it
 *
 * While dragging, nothing on the board changes: moves are an on-screen offset,
 * resizes are preview copies. The board changes once, on release, with one
 * update per shape: clean for undo, and one small message per shape over the network later.
 */
export function useSelectTool({ shapes, selectedIds, setSelectedIds, onMove, onResize, onEditText, disabled }: SelectOptions) {
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [hoverCursor, setHoverCursor] = useState<string | null>(null)
  const [dragOffset, setDragOffset] = useState<Vec | null>(null)
  const [marquee, setMarquee] = useState<Box | null>(null)
  const [preview, setPreview] = useState<Shape[] | null>(null)
  const [activeCursor, setActiveCursor] = useState<string | null>(null)

  const interaction = useRef<Interaction | null>(null)
  const lastPress = useRef<{ id: string; time: number } | null>(null)

  const selected = shapes.filter((s) => selectedIds.includes(s.id))

  /** Ends whatever is in progress without applying it. */
  function cancel() {
    interaction.current = null
    setDragOffset(null)
    setMarquee(null)
    setPreview(null)
    setActiveCursor(null)
  }

  // Escape mid-drag puts everything back. Shift/Alt pressed or released
  // mid-resize update the preview right away, without moving the pointer.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const a = interaction.current
      if (!a) return
      if (e.type === 'keydown' && e.key === 'Escape') {
        cancel()
        return
      }
      if ((a.kind === 'resize' || a.kind === 'lineEnd') && (e.key === 'Shift' || e.key === 'Alt')) {
        e.preventDefault() // stops Alt from focusing the browser menu
        if (a.kind === 'resize') a.mods = modsOf(e)
        else a.shift = e.shiftKey
        setPreview(previewOf(a))
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
    }
  }, [])

  /** The resize handle or line end under p, if any. Handles win over shapes. */
  function gripAt(p: Vec, pointerType: string): { handle: Handle; box: Box } | { end: LineEnd; line: LineShape } | null {
    if (selected.length === 0) return null
    const radius = handleRadius(pointerType)

    if (selected.length === 1 && selected[0].type === 'line') {
      const line = selected[0]
      for (const [end, [x, y]] of Object.entries(lineEnds(line)) as [LineEnd, Vec][]) {
        if (Math.abs(p[0] - x) <= radius && Math.abs(p[1] - y) <= radius) return { end, line }
      }
      return null
    }

    const box = selectionBox(selected)
    if (!box) return null
    const handle = handleAtPoint(box, handlesFor(selected, box), p, radius)
    return handle ? { handle, box } : null
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (disabled || interaction.current) return
    if (e.pointerType === 'mouse' && e.button !== 0) return

    const rect = e.currentTarget.getBoundingClientRect()
    const p = toCanvasPoint(e.clientX, e.clientY, rect)

    // 1. A resize handle or line end.
    const grip = gripAt(p, e.pointerType)
    if (grip) {
      e.currentTarget.setPointerCapture(e.pointerId)
      if ('end' in grip) {
        interaction.current = { kind: 'lineEnd', pointerId: e.pointerId, rect, end: grip.end, original: grip.line, last: p, shift: e.shiftKey }
        setActiveCursor('crosshair')
      } else {
        interaction.current = {
          kind: 'resize',
          pointerId: e.pointerId,
          rect,
          start: p,
          last: p,
          handle: grip.handle,
          box: grip.box,
          originals: selected,
          mods: modsOf(e),
          // Text can only scale evenly, so a lone text shape always keeps its proportions.
          lockAspect: selected.length === 1 && selected[0].type === 'text',
        }
        setActiveCursor(HANDLE_CURSORS[grip.handle])
      }
      return
    }

    const hit = shapeAtPoint(shapes, p, shapeTolerance(e.pointerType))

    // 2. Empty space: start a selection box. Shift keeps what's already selected.
    if (!hit) {
      const base = e.shiftKey ? selectedIds : []
      setSelectedIds(base)
      e.currentTarget.setPointerCapture(e.pointerId)
      interaction.current = { kind: 'marquee', pointerId: e.pointerId, rect, start: p, base }
      lastPress.current = null
      return
    }

    // 3. Double press on text: edit it.
    const now = performance.now()
    const prev = lastPress.current
    lastPress.current = { id: hit.id, time: now }
    if (hit.type === 'text' && prev?.id === hit.id && now - prev.time < DOUBLE_TAP_MS) {
      e.preventDefault() // keep focus off the page so the editor can take it
      lastPress.current = null
      onEditText(hit)
      return
    }

    // 4. A shape: select it and get ready to move.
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
    const a = interaction.current

    if (!a) {
      // Hover feedback: mouse and stylus only, touch has no hover.
      if (e.pointerType === 'touch' || disabled) return
      const p = toCanvasPoint(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      const grip = gripAt(p, e.pointerType)
      const cursor = grip ? ('end' in grip ? 'crosshair' : HANDLE_CURSORS[grip.handle]) : null
      const id = grip ? null : (shapeAtPoint(shapes, p, shapeTolerance(e.pointerType))?.id ?? null)
      if (cursor !== hoverCursor) setHoverCursor(cursor)
      if (id !== hoverId) setHoverId(id)
      return
    }
    if (e.pointerId !== a.pointerId) return

    const p = toCanvasPoint(e.clientX, e.clientY, a.rect)

    switch (a.kind) {
      case 'move': {
        const dx = p[0] - a.start[0]
        const dy = p[1] - a.start[1]
        // Ignore tiny jitter so a click never nudges a shape by a pixel.
        if (!a.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
        if (!a.moved) setActiveCursor('move')
        a.moved = true
        setDragOffset([dx, dy])
        return
      }
      case 'resize':
        a.last = p
        a.mods = modsOf(e)
        setPreview(previewOf(a))
        return
      case 'lineEnd':
        a.last = p
        a.shift = e.shiftKey
        setPreview(previewOf(a))
        return
      case 'marquee': {
        // Everything fully inside the box, plus what Shift kept.
        const box = dragBox(a.start, p, { shift: false, alt: false })
        setMarquee(box)
        const inside = shapes.filter((s) => containsBox(box, getBounds(s))).map((s) => s.id)
        setSelectedIds([...new Set([...a.base, ...inside])])
      }
    }
  }

  function onPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    const a = interaction.current
    if (!a || e.pointerId !== a.pointerId) return

    if (a.kind === 'move') {
      if (a.moved && dragOffset) {
        onMove(selectedIds, dragOffset[0], dragOffset[1])
      } else if (!a.moved && a.wasSelected && !e.shiftKey && selectedIds.length > 1) {
        // A plain click (no drag) on one shape of a group selects just that shape.
        setSelectedIds([a.clickedId])
      }
    } else if ((a.kind === 'resize' || a.kind === 'lineEnd') && preview) {
      onResize(preview)
    }
    cancel() // clears the interaction, offset, preview and box
  }

  const busy = dragOffset !== null || marquee !== null || preview !== null
  const hovered = !busy && hoverId ? (shapes.find((s) => s.id === hoverId) ?? null) : null

  return {
    hovered,
    dragOffset,
    marquee,
    /** Resized copies of the selected shapes while a resize is in progress. */
    preview,
    /** The cursor the select tool wants right now, or null for the default. */
    cursor: activeCursor ?? (busy ? null : (hoverCursor ?? (hovered ? 'move' : null))),
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: cancel,
      onPointerLeave: () => {
        setHoverId(null)
        setHoverCursor(null)
      },
    },
  }
}
