import type { PenShape, Shape } from '@shared/types'
import { useDrawing } from '../hooks/useDrawing'
import { ShapeView } from './ShapeView'

interface CanvasProps {
  shapes: Shape[]
  color: string
  strokeWidth: number
  userId: string
  onCommit: (shape: PenShape) => void
}

/**
 * The board: one full-screen SVG. The screen is just a picture of the
 * `shapes` array, plus the draft stroke while you are drawing.
 */
export function Canvas({ shapes, color, strokeWidth, userId, onCommit }: CanvasProps) {
  const { draft, handlers } = useDrawing({ color, strokeWidth, userId, onCommit })
  const isEmpty = shapes.length === 0 && !draft

  return (
    <div className="relative h-full w-full">
      <svg
        {...handlers}
        className="block h-full w-full cursor-crosshair touch-none select-none"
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
