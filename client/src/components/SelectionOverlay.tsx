import type { Shape } from '@shared/types'
import type { Box } from '../lib/geometry'
import { handlePosition, handlesFor, lineEnds, selectionBox } from '../lib/resize'

interface SelectionOverlayProps {
  /** Selected shapes, already resized if a resize is in progress. */
  selected: Shape[]
  hovered: Shape | null
  /** How far the selection is being dragged right now, if at all. */
  dragOffset: [number, number] | null
  marquee: Box | null
}

/** Handle size in px. */
const HANDLE = 8

/**
 * Selection UI drawn on top of the shapes. It is pure feedback: none of it
 * is board data, and pointer events pass straight through it (the select
 * tool finds handles with maths, the same way it finds shapes).
 */
export function SelectionOverlay({ selected, hovered, dragOffset, marquee }: SelectionOverlayProps) {
  const [dx, dy] = dragOffset ?? [0, 0]
  const isGroup = selected.length > 1
  const box = selectionBox(selected)
  const singleLine = selected.length === 1 && selected[0].type === 'line' ? selected[0] : null

  return (
    <g pointerEvents="none" fill="none" stroke="var(--color-accent)">
      {hovered && !selected.some((s) => s.id === hovered.id) && (
        <BoxOutline box={selectionBox([hovered])!} strokeWidth={1.5} opacity={0.45} />
      )}

      <g transform={`translate(${dx} ${dy})`}>
        {/* In a group, each shape gets a faint outline inside the group box. */}
        {isGroup && selected.map((s) => <BoxOutline key={s.id} box={selectionBox([s])!} strokeWidth={1} opacity={0.4} />)}

        {singleLine ? (
          // A single line: no box, just a grip on each end.
          Object.values(lineEnds(singleLine)).map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={HANDLE / 2 + 1} fill="white" strokeWidth={1.5} />
          ))
        ) : (
          box && (
            <>
              <BoxOutline box={box} strokeWidth={1.5} dashed={isGroup} />
              {handlesFor(selected, box).map((h) => {
                const [x, y] = handlePosition(box, h)
                return (
                  <rect key={h} x={x - HANDLE / 2} y={y - HANDLE / 2} width={HANDLE} height={HANDLE} rx={2} fill="white" strokeWidth={1.5} />
                )
              })}
            </>
          )
        )}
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
