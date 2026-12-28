import { useEffect, useRef, useState } from 'react'
import type { Shape, TextShape } from '@shared/types'
import { useDrawing } from '../hooks/useDrawing'
import { useSelectTool } from '../hooks/useSelectTool'
import { LIMITS } from '@shared/limits'
import { now } from '../lib/clock'
import { createId } from '../lib/id'
import { measureText } from '../lib/measureText'
import { selectionBox } from '../lib/resize'
import { fontSizeFor, TEXT_LINE_HEIGHT, TOOLS, type Tool } from '../lib/tools'
import type { BoardAction } from '../store/boardReducer'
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
  x: number
  y: number
  color: string
  fontSize: number
  /** Set when editing an existing shape. */
  shape?: TextShape
}

/**
 * The board: one full-screen SVG. The screen is just a picture of the
 * `shapes` array, plus the draft, the selection and the text box.
 */
export function Canvas({
  shapes,
  tool,
  color,
  strokeWidth,
  userId,
  selectedIds,
  setSelectedIds,
  apply,
  onMove,
  onResize,
  onDeleteSelected,
}: CanvasProps) {
  const [editing, setEditing] = useState<Editing | null>(null)
  const fontSize = fontSizeFor(strokeWidth)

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

  const drawing = useDrawing({
    tool,
    color,
    strokeWidth,
    userId,
    onCommit: (shape) => apply([{ type: 'shape:add', shape }]),
    // Centre the first line on the click point instead of hanging below it.
    onTextStart: (x, y) => setEditing({ x, y: y - (fontSize * TEXT_LINE_HEIGHT) / 2, color, fontSize }),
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
      setEditing({ x: shape.x, y: shape.y, color: shape.color, fontSize: shape.fontSize, shape })
    },
    disabled: editing !== null,
  })

  function finishText(raw: string) {
    const at = editing
    setEditing(null)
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
    apply([
      {
        type: 'shape:add',
        shape: {
          id: createId(),
          type: 'text',
          x: at.x,
          y: at.y,
          text,
          fontSize: at.fontSize,
          ...measureText(text, at.fontSize),
          color: at.color,
          strokeWidth,
          updatedAt: now(),
          updatedBy: userId,
        },
      },
    ])
  }

  const selectedSet = new Set(selectedIds)
  const offset = select.dragOffset
  // During a resize, the preview copies stand in for the real shapes.
  const previewById = new Map(select.preview?.map((s) => [s.id, s] as const))
  const selected = select.preview ?? shapes.filter((s) => selectedSet.has(s.id))

  // The Delete bar: only for a settled selection, hidden while dragging, resizing or box-selecting.
  const busy = offset !== null || select.preview !== null || select.marquee !== null
  const actionBox = tool === 'select' && !editing && !busy && view ? selectionBox(selected) : null

  const isEmpty = shapes.length === 0 && !drawing.draft && !editing
  const cursor = (tool === 'select' && select.cursor) || TOOLS.find((t) => t.id === tool)?.cursor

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
          return <ShapeView key={shape.id} shape={previewById.get(shape.id) ?? shape} />
        })}
        {drawing.draft && <ShapeView shape={drawing.draft} isDraft />}

        {tool === 'select' && !editing && (
          <SelectionOverlay selected={selected} hovered={select.hovered} dragOffset={offset} marquee={select.marquee} />
        )}
      </svg>

      {editing && (
        <TextEditor
          key={editing.shape?.id ?? 'new'}
          x={editing.x}
          y={editing.y}
          color={editing.color}
          fontSize={editing.fontSize}
          initialText={editing.shape?.text}
          onDone={finishText}
        />
      )}

      {actionBox && view && (
        <SelectionActions box={actionBox} view={view} count={selected.length} onDelete={onDeleteSelected} />
      )}

      {/* Empty state: a quiet hint that disappears as soon as you draw. */}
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
