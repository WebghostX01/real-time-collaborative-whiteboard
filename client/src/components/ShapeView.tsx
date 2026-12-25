import { memo } from 'react'
import { getStroke } from 'perfect-freehand'
import type { PenShape, Shape } from '@shared/types'
import { outlineToSvgPath } from '../lib/geometry'
import { TEXT_LINE_HEIGHT } from '../lib/tools'

/**
 * Builds the ink outline for a pen stroke. perfect-freehand returns a polygon
 * around the points that is wider where pressure is high, and we fill it.
 */
function penPath(shape: PenShape, complete: boolean): string {
  const hasRealPressure = shape.points.some((p) => p[2] !== undefined)
  // Our points have an optional third value; the library wants plain number
  // arrays. At runtime they're identical (pressure is absent, never undefined).
  const outline = getStroke(shape.points as number[][], {
    // Ink is filled, not stroked, and thins out under low pressure, so it needs
    // more width than a rect outline to look equally heavy.
    size: shape.strokeWidth * 2,
    thinning: 0.6, // how much pressure changes the width
    smoothing: 0.5, // how soft the edges are
    streamline: 0.5, // how much to steady a shaky hand
    simulatePressure: !hasRealPressure, // mouse/touch: fake pressure from speed
    last: complete, // a finished stroke gets a proper end cap
  })
  return outlineToSvgPath(outline)
}

interface ShapeViewProps {
  shape: Shape
  /** True for the stroke still being drawn. */
  isDraft?: boolean
}

/**
 * Draws ONE shape as an SVG element. It holds no state: give it the same
 * shape data and it always draws the same thing.
 *
 * `memo` skips re-rendering when the shape object hasn't changed. Without it,
 * every pointer move while drawing would recompute the ink of every stroke on the board.
 */
export const ShapeView = memo(function ShapeView({ shape, isDraft = false }: ShapeViewProps) {
  const stroke = {
    stroke: shape.color,
    strokeWidth: shape.strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  }

  switch (shape.type) {
    case 'pen':
      // Points are relative, so shift the whole path to (x, y).
      return <path d={penPath(shape, !isDraft)} fill={shape.color} transform={`translate(${shape.x} ${shape.y})`} />

    case 'rect':
      return <rect x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={6} {...stroke} />

    case 'ellipse':
      // SVG ellipses are defined by centre and radii, so convert from the box.
      return (
        <ellipse
          cx={shape.x + shape.width / 2}
          cy={shape.y + shape.height / 2}
          rx={shape.width / 2}
          ry={shape.height / 2}
          {...stroke}
        />
      )

    case 'line':
      return <line x1={shape.x} y1={shape.y} x2={shape.x + shape.width} y2={shape.y + shape.height} {...stroke} />

    case 'text': {
      // SVG has no automatic line breaks: each line is its own <tspan>,
      // spaced like the HTML editor so text doesn't jump when you finish typing.
      const lineHeight = shape.fontSize * TEXT_LINE_HEIGHT
      return (
        <text fill={shape.color} fontSize={shape.fontSize} className="font-sans font-semibold whitespace-pre">
          {shape.text.split('\n').map((line, i) => (
            <tspan
              key={i}
              x={shape.x}
              y={shape.y + i * lineHeight + lineHeight / 2}
              dominantBaseline="central" // y is the middle of the line, like in the HTML line box
            >
              {line}
            </tspan>
          ))}
        </text>
      )
    }
  }
})
