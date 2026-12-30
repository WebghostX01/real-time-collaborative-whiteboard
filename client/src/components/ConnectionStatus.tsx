import { useEffect, useState, type ReactNode } from 'react'
import type { ConnectionStatus as Status } from '../hooks/useBoardSync'

/** After this long still connecting, the server is probably asleep (free hosting) rather than slow. */
export const WAKE_HINT_MS = 4000

/**
 * A small pill that only appears when something's wrong with the connection.
 * When everything works, it stays out of the way. Sits in the avatar row.
 */
export function ConnectionStatus({ status }: { status: Status }) {
  return (
    // Phones: below the avatar row, so it never covers undo/redo in the top-left.
    <div role="status" aria-live="polite" className="pointer-events-none max-sm:absolute max-sm:top-full max-sm:right-0 max-sm:mt-2">
      {status === 'connecting' && <Connecting />}
      {status === 'offline' && <Pill dot="bg-red-500">Offline</Pill>}
    </div>
  )
}

/**
 * "Connecting…", and if that drags on, an honest explanation: the free
 * server sleeps when nobody's used it for a while and takes about half a
 * minute to wake. Mounted only while connecting, so it starts fresh each time.
 */
function Connecting() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), WAKE_HINT_MS)
    return () => clearTimeout(t)
  }, [])

  if (!slow) return <Pill dot="animate-pulse bg-amber-400">Connecting…</Pill>
  return (
    <Pill dot="animate-pulse bg-amber-400" wide>
      <span>
        Waking up the server…
        <span className="block font-normal">Free hosting naps when idle. About 30 seconds.</span>
      </span>
    </Pill>
  )
}

function Pill({ dot, wide = false, children }: { dot: string; wide?: boolean; children: ReactNode }) {
  return (
    <span className={`flex animate-[toast-in_200ms_ease-out] items-center gap-2 ${wide ? 'rounded-2xl whitespace-nowrap' : 'rounded-full'} border border-line bg-surface/90 px-3 py-1.5 text-xs font-medium text-muted shadow-sm backdrop-blur-md`}>
      <span className={`size-2 shrink-0 rounded-full ${dot}`} />
      {children}
    </span>
  )
}
