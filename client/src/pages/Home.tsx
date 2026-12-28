import { getStroke } from 'perfect-freehand'
import { ArrowRight, Plus } from 'lucide-react'
import { nanoid } from 'nanoid'
import { useNavigate } from 'react-router'
import { outlineToSvgPath } from '../lib/geometry'

/**
 * Board ids are the only thing between a stranger and your board (until
 * Phase 4's share settings), so they're long and random: 12 characters from
 * a 64-letter alphabet, about 4.7 × 10²¹ possibilities.
 */
const BOARD_ID_LENGTH = 12

/** A hand-drawn underline in real ink, made with the same pen engine as the board. */
const UNDERLINE = outlineToSvgPath(
  getStroke(
    Array.from({ length: 30 }, (_, i) => [i * 8, Math.sin(i / 5) * 3 + i * 0.15]),
    { size: 6, thinning: 0.6, smoothing: 0.5, streamline: 0.5, simulatePressure: true, last: true },
  ),
)

const dotGrid = {
  backgroundImage: 'radial-gradient(var(--color-line) 1px, transparent 1px)',
  backgroundSize: '24px 24px',
}

export function Home() {
  const navigate = useNavigate()
  const newBoard = () => navigate(`/board/${nanoid(BOARD_ID_LENGTH)}`)

  return (
    <main className="flex min-h-full flex-col items-center justify-center px-6 py-16" style={dotGrid}>
      <div className="flex max-w-md flex-col items-center text-center">
        <h1 className="relative text-5xl font-semibold tracking-tight sm:text-6xl">
          Inkroom
          <svg aria-hidden viewBox="-6 -10 250 22" className="absolute -bottom-4 left-0 w-full text-accent">
            <path d={UNDERLINE} fill="currentColor" />
          </svg>
        </h1>

        <p className="mt-9 text-lg text-muted">A whiteboard for thinking together. Open a board, share the link, and draw on it at the same time.</p>

        <button
          type="button"
          onClick={newBoard}
          className="group mt-9 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 font-medium text-white shadow-lg shadow-accent/25 transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-accent/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-0"
        >
          <Plus size={18} strokeWidth={2.25} />
          New board
          <ArrowRight size={16} className="-ml-1 w-0 opacity-0 transition-all group-hover:ml-0 group-hover:w-4 group-hover:opacity-100" />
        </button>

        <p className="mt-4 text-sm text-muted">No sign-up. Anyone with the link can join.</p>
      </div>
    </main>
  )
}
