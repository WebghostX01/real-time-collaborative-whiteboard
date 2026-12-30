import { useEffect, useMemo, useState } from 'react'
import { getStroke } from 'perfect-freehand'
import { ArrowRight, Loader2, Plus, X } from 'lucide-react'
import { nanoid } from 'nanoid'
import { Link, useNavigate } from 'react-router'
import type { BoardSummary } from '@shared/boardMeta'
import { ShapeView } from '../components/ShapeView'
import { ApiError, createBoard, getBoardSummary, wakeServer } from '../lib/api'
import { outlineToSvgPath } from '../lib/geometry'
import { forgetBoard, getRecentBoards, type RecentBoard } from '../lib/recentBoards'
import { loadShapes } from '../lib/storage'
import { thumbnailView } from '../lib/thumbnail'
import { timeAgo } from '../lib/time'

/**
 * Fallback id when the server can't be reached: as long and random as the
 * server's own (12 characters from a 64-letter alphabet, about 4.7 × 10²¹
 * possibilities), since the id is the only thing between a stranger and your board.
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
  const [creating, setCreating] = useState(false)
  const [recent, setRecent] = useState(getRecentBoards)
  // Start waking the server now, so it's ready by the time a board opens.
  useEffect(wakeServer, [])

  async function newBoard() {
    if (creating) return
    setCreating(true)
    let id: string
    try {
      id = (await createBoard()).id
    } catch {
      // Server unreachable: the board is created on first join instead.
      id = nanoid(BOARD_ID_LENGTH)
    }
    navigate(`/board/${id}`)
  }

  function remove(id: string) {
    forgetBoard(id)
    setRecent((list) => list.filter((b) => b.id !== id))
  }

  return (
    <main className="flex min-h-full flex-col items-center px-6 py-16 sm:py-24" style={dotGrid}>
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
          disabled={creating}
          className="group mt-9 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 font-medium text-white shadow-lg shadow-accent/25 transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-accent/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-0 disabled:cursor-wait disabled:opacity-80"
        >
          {creating ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} strokeWidth={2.25} />}
          New board
          <ArrowRight size={16} className="-ml-1 w-0 opacity-0 transition-all group-hover:ml-0 group-hover:w-4 group-hover:opacity-100" />
        </button>

        <p className="mt-4 text-sm text-muted">No sign-up. Anyone with the link can join.</p>
      </div>

      {recent.length > 0 && <YourBoards boards={recent} onRemove={remove} />}
    </main>
  )
}

/** Boards you've opened in this browser, newest first. */
function YourBoards({ boards, onRemove }: { boards: RecentBoard[]; onRemove: (id: string) => void }) {
  const summaries = useSummaries(boards)
  return (
    <section aria-labelledby="your-boards" className="mt-16 w-full max-w-4xl">
      <h2 id="your-boards" className="mb-4 text-sm font-semibold text-muted">
        Your boards
      </h2>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {boards.map((b) => (
          <BoardCard key={b.id} board={b} summary={summaries[b.id]} onRemove={() => onRemove(b.id)} />
        ))}
      </ul>
    </section>
  )
}

/** "missing" = the server has never saved it (or it was never drawn on). */
type SummaryState = BoardSummary | 'missing' | undefined

/** Fetches each board's latest title and edit time; failures just leave the local info in place. */
function useSummaries(boards: RecentBoard[]): Record<string, SummaryState> {
  const [summaries, setSummaries] = useState<Record<string, SummaryState>>({})
  const ids = boards.map((b) => b.id).join(',')
  useEffect(() => {
    let cancelled = false
    for (const id of ids.split(',')) {
      getBoardSummary(id).then(
        (s) => !cancelled && setSummaries((all) => ({ ...all, [id]: s })),
        (e: unknown) => !cancelled && e instanceof ApiError && e.status === 404 && setSummaries((all) => ({ ...all, [id]: 'missing' })),
      )
    }
    return () => {
      cancelled = true
    }
  }, [ids])
  return summaries
}

const THUMB_ASPECT = 16 / 10

function BoardCard({ board, summary, onRemove }: { board: RecentBoard; summary: SummaryState; onRemove: () => void }) {
  const shapes = useMemo(() => loadShapes(board.id), [board.id])
  const view = useMemo(() => thumbnailView(shapes, THUMB_ASPECT), [shapes])
  const info = typeof summary === 'object' ? summary : null
  const title = info?.title ?? board.title
  const when = info ? `Edited ${timeAgo(info.updatedAt)}` : `Opened ${timeAgo(board.visitedAt)}`

  return (
    <li className="group relative">
      <Link
        to={`/board/${board.id}`}
        className="block overflow-hidden rounded-2xl border border-line bg-surface shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <div className="aspect-[16/10] border-b border-line bg-canvas">
          {view ? (
            <svg aria-hidden viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} className="size-full">
              {shapes.map((s) => (
                <ShapeView key={s.id} shape={s} />
              ))}
            </svg>
          ) : (
            <div className="flex size-full items-center justify-center text-xs text-muted">{info && info.shapeCount > 0 ? `${info.shapeCount} shapes` : 'Empty board'}</div>
          )}
        </div>
        <div className="px-4 py-3 pr-10">
          <p className="truncate text-sm font-medium text-ink">{title}</p>
          <p className="mt-0.5 text-xs text-muted">{when}</p>
        </div>
      </Link>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${title} from your boards`}
        title="Remove from your boards"
        className="absolute right-2.5 bottom-3 rounded-lg p-1.5 text-muted opacity-0 transition hover:bg-canvas hover:text-ink focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent group-hover:opacity-100 max-sm:opacity-100"
      >
        <X size={15} />
      </button>
    </li>
  )
}
