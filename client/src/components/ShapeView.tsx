import type { Shape } from '@shared/types'
import { pointsToPath } from '../lib/geometry'

/**
 * Draws ONE shape as an SVG element. It holds no state: give it the same
 * shape data and it always draws the same thing. That is what lets undo,
 * sync and saving work later by only changing data.
 */
export function ShapeView({ shape }: { shape: Shape }) {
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
      return (
        <path d={pointsToPath(shape.points)} transform={`translate(${shape.x} ${shape.y})`} {...stroke} />
      )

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

    case 'text':
      return (
        <text
          x={shape.x}
          y={shape.y}
          fill={shape.color}
          fontSize={shape.fontSize}
          dominantBaseline="hanging" // makes y the top of the text, not its baseline
          className="font-sans font-semibold select-none"
        >
          {shape.text}
        </text>
      )
  }
}
