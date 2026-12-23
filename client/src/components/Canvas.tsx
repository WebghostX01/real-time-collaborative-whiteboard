import type { Shape } from '@shared/types'
import { ShapeView } from './ShapeView'

/**
 * The board: one full-screen SVG. The screen is just a picture of the
 * `shapes` array: map over the data and draw each item.
 */
export function Canvas({ shapes }: { shapes: Shape[] }) {
  return (
    <svg className="block h-full w-full touch-none" role="img" aria-label="Whiteboard">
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
    </svg>
  )
}
