import type { ServerToClientEvents } from '@shared/events'
import type { PresenceUser } from '@shared/presence'
import type { Shape } from '@shared/types'
import { useLiveByUser } from '../hooks/useLiveByUser'
import { selectionBox } from '../lib/resize'

// Other people's selections, drawn inside the canvas. (Their live previews
// are drawn by the canvas itself, because they replace shapes on the board.)

function readSelection({ ids }: Parameters<ServerToClientEvents['selection:change']>[0]): string[] | null {
  return Array.isArray(ids) && ids.length > 0 && ids.every((id) => typeof id === 'string') ? ids : null
}

interface LayerProps {
  present: ReadonlySet<string>
  selfId: string
}

/** Rough label width: avoids measuring text for a small tag. */
const labelWidth = (name: string) => Math.round(name.length * 6.4 + 12)

/**
 * What other people have selected: an outline in their colour with their
 * name on it, so two people don't unknowingly work on the same shape.
 */
export function RemoteSelections({ present, selfId, people, shapes }: LayerProps & { people: PresenceUser[]; shapes: Shape[] }) {
  const selections = useLiveByUser('selection:change', readSelection, selfId, present)
  return (
    <g pointerEvents="none">
      {[...selections].map(([userId, ids]) => {
        const person = people.find((p) => p.id === userId)
        const set = new Set(ids)
        const box = person ? selectionBox(shapes.filter((s) => set.has(s.id))) : null
        if (!person || !box) return null
        const labelY = box.y >= 20 ? box.y - 20 : box.y + box.height + 4
        return (
          <g key={userId}>
            <rect x={box.x} y={box.y} width={box.width} height={box.height} rx={2} fill="none" stroke={person.color} strokeWidth={1.5} />
            <rect x={box.x} y={labelY} width={labelWidth(person.name)} height={16} rx={4} fill={person.color} />
            <text x={box.x + 6} y={labelY + 11.5} fill="#fff" fontSize={11} fontWeight={600} fontFamily="inherit">
              {person.name}
            </text>
          </g>
        )
      })}
    </g>
  )
}
