import type { Shape } from '@shared/types'
import type { Box } from '../lib/geometry'
import { getBounds, unionBoxes } from '../lib/hitTest'

interface SelectionOverlayProps {
  selected: Shape[]
  hovered: Shape | null
  /** How far the selection is being dragged right now, if at all. */
  dragOffset: [number, number] | null
  marquee: Box | null
}

/** Space between a shape and its outline, so the outline never touches the ink. */
const GAP = 4

const outset = (b: Box): Box => ({ x: b.x - GAP, y: b.y - GAP, width: b.width + GAP * 2, height: b.height + GAP * 2 })

/**
 * Selection UI drawn on top of the shapes. It is pure feedback: none of it
 * is board data, and pointer events pass straight through it.
 */
export function SelectionOverlay({ selected, hovered, dragOffset, marquee }: SelectionOverlayProps) {
  const [dx, dy] = dragOffset ?? [0, 0]
  const boxes = selected.map((s) => outset(getBounds(s)))
  const group = selected.length > 1 ? unionBoxes(boxes) : null

  return (
    <g pointerEvents="none" fill="none" stroke="var(--color-accent)">
      {hovered && !selected.some((s) => s.id === hovered.id) && (
        <BoxOutline box={outset(getBounds(hovered))} strokeWidth={1.5} opacity={0.45} />
      )}

      <g transform={`translate(${dx} ${dy})`}>
        {/* Each selected shape gets a light outline; a group also gets one box around all of them. */}
        {boxes.map((b, i) => (
          <BoxOutline key={selected[i].id} box={b} strokeWidth={group ? 1 : 1.5} opacity={group ? 0.5 : 1} />
        ))}
        {group && <BoxOutline box={outset(group)} strokeWidth={1.5} dashed />}
      </g>

      {marquee && (
        <rect
          x={marquee.x}
          y={marquee.y}
          width={marquee.width}
          height={marquee.height}
          rx={2}
          fill="var(--color-accent)"
          fillOpacity={0.06}
          strokeWidth={1}
        />
      )}
    </g>
  )
}

function BoxOutline({ box, strokeWidth, opacity = 1, dashed = false }: { box: Box; strokeWidth: number; opacity?: number; dashed?: boolean }) {
  return (
    <rect
      x={box.x}
      y={box.y}
      width={box.width}
      height={box.height}
      rx={4}
      strokeWidth={strokeWidth}
      strokeOpacity={opacity}
      strokeDasharray={dashed ? '4 4' : undefined}
    />
  )
}
