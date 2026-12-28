import { useEffect, useMemo, useRef, useState } from 'react'
import type { ServerToClientEvents } from '@shared/events'
import { LIMITS } from '@shared/limits'
import type { PresenceUser } from '@shared/presence'
import type { Shape, TextShape } from '@shared/types'
import { isShape } from '@shared/validate'
import { useDrawing } from '../hooks/useDrawing'
import { useLiveByUser } from '../hooks/useLiveByUser'
import { useSelectTool } from '../hooks/useSelectTool'
import { useShareCursor } from '../hooks/useShareCursor'
import { now } from '../lib/clock'
import { toolCursor } from '../lib/cursors'
import { createId } from '../lib/id'
import { sendLive } from '../lib/live'
import { measureText } from '../lib/measureText'
import { splitRemoteLive } from '../lib/remoteLive'
import { selectionBox } from '../lib/resize'
import { fontSizeFor, TEXT_LINE_HEIGHT, type Tool } from '../lib/tools'
import type { BoardAction } from '../store/boardReducer'
import { RemoteSelections } from './RemoteActivity'
import { RemoteCursors } from './RemoteCursors'
import { SelectionActions } from './SelectionActions'
import { SelectionOverlay } from './SelectionOverlay'
import { ShapeView } from './ShapeView'
import { TextEditor } from './TextEditor'

interface CanvasProps {
  shapes: Shape[]
  tool: Tool
  color: string
  strokeWidth: number
  userId: string
  /** Everyone on the board right now (empty while offline). */
  people: PresenceUser[]
  selectedIds: string[]
  setSelectedIds: (ids: string[]) => void
  /** Applies changes as one undo step. */
  apply: (actions: BoardAction[]) => void
  onMove: (ids: string[], dx: number, dy: number) => void
  onResize: (shapes: Shape[]) => void
  onDeleteSelected: () => void
}

/** An open text box: new text, or an existing text shape being edited. */
interface Editing {
  /** The text shape's id: the existing shape's, or a new one chosen when the box opens. */
  id: string
  x: number
  y: number
  color: string
  fontSize: number
  /** Set when editing an existing shape. */
  shape?: TextShape
}

/** Other people's live previews: every shape must be valid, or the whole message is ignored. */
function readLive({ shapes }: Parameters<ServerToClientEvents['draft:update']>[0]): Shape[] | null {
  return Array.isArray(shapes) && shapes.length > 0 && shapes.every(isShape) ? shapes : null
}

/**
 * The board: one full-screen SVG. The screen is just a picture of the
 * `shapes` array, plus the draft, the selection, the text box, and what
 * everyone else is doing right now.
 */
export function Canvas({
  shapes,
  tool,
  color,
  strokeWidth,
  userId,
  people,
  selectedIds,
  setSelectedIds,
  apply,
  onMove,
  onResize,
  onDeleteSelected,
}: CanvasProps) {
  const [editing, setEditing] = useState<Editing | null>(null)
  /** What's in the text box right now, for the live preview (null until the first keystroke). */
  const [typed, setTyped] = useState<string | null>(null)
  const fontSize = fontSizeFor(strokeWidth)

  function openEditor(next: Editing) {
    setTyped(null)
    setEditing(next)
  }

  // The canvas's size on screen, kept up to date, so floating UI can stay inside it.
  const containerRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<{ width: number; height: number } | null>(null)
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setView({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useShareCursor(containerRef)

  const drawing = useDrawing({
    tool,
    color,
    strokeWidth,
    userId,
    onCommit: (shape) => apply([{ type: 'shape:add', shape }]),
    // Centre the first line on the click point instead of hanging below it.
    onTextStart: (x, y) => openEditor({ id: createId(), x, y: y - (fontSize * TEXT_LINE_HEIGHT) / 2, color, fontSize }),
    disabled: editing !== null,
  })

  const select = useSelectTool({
    shapes,
    selectedIds,
    setSelectedIds,
    onMove,
    onResize,
    onEditText: (shape) => {
      setSelectedIds([shape.id])
      openEditor({ id: shape.id, x: shape.x, y: shape.y, color: shape.color, fontSize: shape.fontSize, shape })
    },
    disabled: editing !== null,
  })

  const selectedSet = new Set(selectedIds)
  const offset = select.dragOffset
  // During a resize, the preview copies stand in for the real shapes.
  const previewById = new Map(select.preview?.map((s) => [s.id, s] as const))
  const selected = select.preview ?? shapes.filter((s) => selectedSet.has(s.id))

  /** The text box's content as a text shape, for the live preview. */
  function typedShape(at: Editing, text: string): TextShape {
    return {
      id: at.id,
      type: 'text',
      x: at.x,
      y: at.y,
      text,
      fontSize: at.fontSize,
      ...measureText(text, at.fontSize),
      color: at.color,
      strokeWidth: at.shape?.strokeWidth ?? strokeWidth,
      updatedAt: now(),
      updatedBy: userId,
    }
  }

  // ── Live activity: what you're doing right now, for everyone else ──
  // Whatever is in progress, as it looks this moment: a stroke or shape being
  // drawn, shapes being moved or resized, or text being typed.
  let live: Shape[] | null = null
  if (drawing.draft) live = [drawing.draft]
  else if (select.preview) live = select.preview
  else if (offset) live = selected.map((s) => ({ ...s, x: s.x + offset[0], y: s.y + offset[1] }))
  else if (editing && typed !== null) {
    const text = typed.slice(0, LIMITS.maxTextLength)
    // Nothing typed yet in a NEW box: nothing to show. Erasing existing text shows it emptying.
    if (text.trim() !== '' || editing.shape) live = [typedShape(editing, text)]
  }
  useEffect(() => {
    sendLive(live)
  })
  // Leaving the board mid-action: stop showing it.
  useEffect(() => () => sendLive(null), [])

  // ── Live activity: what everyone else is doing ──
  const present = useMemo(() => new Set(people.map((p) => p.id)), [people])
  const remoteLive = useLiveByUser('draft:update', readLive, userId, present)
  const shapeIds = useMemo(() => new Set(shapes.map((s) => s.id)), [shapes])
  const { edits: remoteEdits, added: remoteNew } = splitRemoteLive(remoteLive, shapeIds)
  // The board as others are shaping it right now: their selection outlines follow along.
  const shapesAsSeen = remoteEdits.size > 0 ? shapes.map((s) => remoteEdits.get(s.id) ?? s) : shapes

  function finishText(raw: string) {
    const at = editing
    setEditing(null)
    setTyped(null)
    if (!at) return
    // Drop trailing blank lines, and stay within the size the server accepts.
    const text = raw.replace(/\s+$/, '').slice(0, LIMITS.maxTextLength)
    const empty = text.trim() === ''

    if (at.shape) {
      // Editing: clearing the text deletes the shape; unchanged text does nothing.
      if (empty) apply([{ type: 'shape:delete', id: at.shape.id }])
      else if (text !== at.shape.text)
        apply([
          {
            type: 'shape:update',
            id: at.shape.id,
            changes: { text, ...measureText(text, at.fontSize) },
            updatedAt: now(),
            updatedBy: userId,
          },
        ])
      return
    }

    if (empty) return // nothing typed: no empty shape
    // Same id as the live preview, so others swap the preview for the real shape without a flicker.
    apply([{ type: 'shape:add', shape: typedShape(at, text) }])
  }

  // The Delete bar: only for a settled selection, hidden while dragging, resizing or box-selecting.
  const busy = offset !== null || select.preview !== null || select.marquee !== null
  const actionBox = tool === 'select' && !editing && !busy && view ? selectionBox(selected) : null

  const isEmpty = shapes.length === 0 && !drawing.draft && !editing && remoteNew.length === 0
  // A handle or shape under the pointer has its own cursor; otherwise Inkroom's cursor for the tool.
  const cursor = (tool === 'select' && select.cursor) || toolCursor(tool, color, strokeWidth)

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <svg
        {...(tool === 'select' ? select.handlers : drawing.handlers)}
        className="block h-full w-full touch-none select-none"
        style={{ cursor }}
        role="img"
        aria-label="Whiteboard"
      >
        <defs>
          <pattern id="dot-grid" width={24} height={24} patternUnits="userSpaceOnUse">
            <circle cx={1} cy={1} r={1} fill="var(--color-line)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#dot-grid)" />

        {shapes.map((shape) => {
          if (editing?.shape?.id === shape.id) return null // the text box stands in for it
          // While dragging, selected shapes are only shifted on screen; the data changes on release.
          if (offset && selectedSet.has(shape.id)) {
            return (
              <g key={shape.id} transform={`translate(${offset[0]} ${offset[1]})`}>
                <ShapeView shape={shape} />
              </g>
            )
          }
          // Your own preview wins over someone else's, then theirs over the saved shape.
          return <ShapeView key={shape.id} shape={previewById.get(shape.id) ?? remoteEdits.get(shape.id) ?? shape} />
        })}

        {/* Shapes other people are drawing or typing right now. */}
        <g opacity={0.6} pointerEvents="none">
          {remoteNew.map(({ key, shape }) => (
            <ShapeView key={key} shape={shape} isDraft />
          ))}
        </g>
        <RemoteSelections present={present} selfId={userId} people={people} shapes={shapesAsSeen} />

        {drawing.draft && <ShapeView shape={drawing.draft} isDraft />}

        {tool === 'select' && !editing && (
          <SelectionOverlay selected={selected} hovered={select.hovered} dragOffset={offset} marquee={select.marquee} />
        )}
      </svg>

      {editing && (
        <TextEditor
          key={editing.id}
          x={editing.x}
          y={editing.y}
          color={editing.color}
          fontSize={editing.fontSize}
          initialText={editing.shape?.text}
          onChange={setTyped}
          onDone={finishText}
        />
      )}

      <RemoteCursors people={people} present={present} selfId={userId} />

      {actionBox && view && (
        <SelectionActions box={actionBox} view={view} count={selected.length} onDelete={onDeleteSelected} />
      )}

      {/* Empty state: a quiet hint that disappears as soon as anyone draws. */}
      <p
        className={`pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted transition-opacity duration-300 ${
          isEmpty ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {tool === 'select' ? 'Pick a tool to start drawing' : 'Draw anywhere to start'}
      </p>
    </div>
  )
}
