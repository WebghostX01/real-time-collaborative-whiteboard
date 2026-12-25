import { useState } from 'react'
import type { Shape } from '@shared/types'
import { useDrawing } from '../hooks/useDrawing'
import { createId } from '../lib/id'
import { fontSizeFor, TEXT_LINE_HEIGHT, TOOLS, type Tool } from '../lib/tools'
import { ShapeView } from './ShapeView'
import { TextEditor } from './TextEditor'

interface CanvasProps {
  shapes: Shape[]
  tool: Tool
  color: string
  strokeWidth: number
  userId: string
  onCommit: (shape: Shape) => void
}

/**
 * The board: one full-screen SVG. The screen is just a picture of the
 * `shapes` array, plus the draft while you are drawing.
 */
export function Canvas({ shapes, tool, color, strokeWidth, userId, onCommit }: CanvasProps) {
  /** Where the text box is open, if it is. */
  const [editing, setEditing] = useState<{ x: number; y: number } | null>(null)
  const fontSize = fontSizeFor(strokeWidth)

  const { draft, handlers } = useDrawing({
    tool,
    color,
    strokeWidth,
    userId,
    onCommit,
    // Centre the first line on the click point instead of hanging below it.
    onTextStart: (x, y) => setEditing({ x, y: y - (fontSize * TEXT_LINE_HEIGHT) / 2 }),
    disabled: editing !== null,
  })

  function finishText(text: string) {
    const at = editing
    setEditing(null)
    const clean = text.replace(/\s+$/, '') // drop trailing blank lines
    if (!at || clean.trim() === '') return // nothing typed: no empty shape
    onCommit({
      id: createId(),
      type: 'text',
      x: at.x,
      y: at.y,
      text: clean,
      fontSize,
      color,
      strokeWidth,
      updatedAt: Date.now(),
      updatedBy: userId,
    })
  }

  const isEmpty = shapes.length === 0 && !draft && !editing
  const cursor = TOOLS.find((t) => t.id === tool)?.cursor

  return (
    <div className="relative h-full w-full overflow-hidden">
      <svg
        {...handlers}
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

        {shapes.map((shape) => (
          // `key` must be stable and unique: the shape id is exactly that.
          <ShapeView key={shape.id} shape={shape} />
        ))}
        {draft && <ShapeView shape={draft} isDraft />}
      </svg>

      {editing && <TextEditor x={editing.x} y={editing.y} color={color} fontSize={fontSize} onDone={finishText} />}

      {/* Empty state: a quiet hint that disappears as soon as you draw. */}
      <p
        className={`pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted transition-opacity duration-300 ${
          isEmpty ? 'opacity-100' : 'opacity-0'
        }`}
      >
        Draw anywhere to start
      </p>
    </div>
  )
}
