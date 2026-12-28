import { useEffect, useRef, useState } from 'react'
import type { ServerToClientEvents } from '@shared/events'
import { isBoardPoint, type PresenceUser } from '@shared/presence'
import { useLiveByUser } from '../hooks/useLiveByUser'
import { ARROW_PATH, ARROW_TIP } from '../lib/cursors'
import { approach } from '../lib/easing'

interface Cursor {
  x: number
  y: number
  /** When it last moved (ms), to fade cursors that have gone still. */
  at: number
}

/** A cursor that hasn't moved for this long fades out until it moves again. */
const IDLE_MS = 5000

function readCursor({ point }: Parameters<ServerToClientEvents['cursor:move']>[0]): Cursor | null {
  return isBoardPoint(point) ? { x: point[0], y: point[1], at: Date.now() } : null
}

interface RemoteCursorsProps {
  people: PresenceUser[]
  present: ReadonlySet<string>
  selfId: string
}

/**
 * Everyone else's cursors, with their names. Positions arrive ~20 times a
 * second; every frame, each cursor eases towards its latest position, so it
 * glides instead of jumping. The easing writes straight to the DOM
 * (no React render per frame), and stops once every cursor has arrived.
 */
export function RemoteCursors({ people, present, selfId }: RemoteCursorsProps) {
  const cursors = useLiveByUser('cursor:move', readCursor, selfId, present)
  const elements = useRef(new Map<string, HTMLDivElement>())
  const shown = useRef(new Map<string, { x: number; y: number }>())

  // Re-check once a second which cursors have gone idle.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    // Forget positions of cursors that are gone.
    for (const id of shown.current.keys()) if (!cursors.has(id)) shown.current.delete(id)

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let last = performance.now()

    const step = (time: number) => {
      const dt = Math.min(time - last, 100) // after a background tab, don't leap
      last = time
      let moving = false
      for (const [id, target] of cursors) {
        const prev = shown.current.get(id)
        let next = { x: target.x, y: target.y }
        if (prev && !reduceMotion) {
          next = { x: approach(prev.x, target.x, dt), y: approach(prev.y, target.y, dt) }
          if (Math.abs(next.x - target.x) < 0.1 && Math.abs(next.y - target.y) < 0.1) next = { x: target.x, y: target.y }
          else moving = true
        }
        shown.current.set(id, next)
        const el = elements.current.get(id)
        if (el) el.style.transform = `translate(${next.x}px, ${next.y}px)`
      }
      if (moving) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [cursors])

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {[...cursors].map(([id, cursor]) => {
        const person = people.find((p) => p.id === id)
        if (!person) return null
        const idle = now - cursor.at > IDLE_MS
        return (
          <div
            key={id}
            ref={(el) => {
              if (!el) return void elements.current.delete(id)
              if (!elements.current.has(id)) {
                // A new cursor starts exactly where it is; the easing takes over from there.
                const at = shown.current.get(id) ?? cursor
                el.style.transform = `translate(${at.x}px, ${at.y}px)`
              }
              elements.current.set(id, el)
            }}
            className={`absolute top-0 left-0 transition-opacity duration-500 will-change-transform ${idle ? 'opacity-0' : 'opacity-100'}`}
          >
            {/* Same arrow as your own cursor, in their colour. Shifted so the tip sits on the point. */}
            <svg width={24} height={24} viewBox="0 0 24 24" className="absolute" style={{ left: -ARROW_TIP, top: -ARROW_TIP }}>
              <path d={ARROW_PATH} transform="translate(0.6 1.2)" fill="#000" fillOpacity={0.2} stroke="#000" strokeOpacity={0.2} strokeWidth={2} strokeLinejoin="round" />
              <path d={ARROW_PATH} fill={person.color} stroke="#fff" strokeWidth={1.75} strokeLinejoin="round" />
            </svg>
            <span
              className="absolute top-4 left-3 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap text-white shadow-sm"
              style={{ backgroundColor: person.color }}
            >
              {person.name}
            </span>
          </div>
        )
      })}
    </div>
  )
}
