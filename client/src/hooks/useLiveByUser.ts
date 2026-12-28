import { useEffect, useMemo, useState } from 'react'
import type { ServerToClientEvents } from '@shared/events'
import { getSocket } from '../lib/socket'

type LiveEvent = 'cursor:move' | 'selection:change' | 'draft:update'
type LivePayload<E extends LiveEvent> = Parameters<ServerToClientEvents[E]>[0]

/**
 * The latest live value (cursor, selection or draft) from each OTHER person on
 * the board. `read` turns a payload into a value, or null to clear it.
 *
 * Anyone not in `present` (they left, or we're offline) is filtered out, so
 * the presence list is the single source of truth for who's here: no
 * separate "clear their cursor" messages are needed when someone leaves.
 *
 * Each component that shows live activity calls this itself, so 20 cursor
 * updates a second only re-render the cursor layer, not the whole board.
 * `read` must be stable (defined outside the component).
 */
export function useLiveByUser<E extends LiveEvent, T>(
  event: E,
  read: (payload: LivePayload<E>) => T | null,
  selfId: string,
  present: ReadonlySet<string>,
): Map<string, T> {
  const [byUser, setByUser] = useState<Map<string, T>>(() => new Map())

  useEffect(() => {
    const socket = getSocket()
    const handler = (payload: LivePayload<E>) => {
      const userId = (payload as { userId?: unknown } | null)?.userId
      if (typeof userId !== 'string' || userId === selfId) return
      const value = read(payload)
      setByUser((prev) => {
        // Live events can arrive just before the presence list that includes
        // the sender; they're kept, and shown once the list catches up.
        if (value === null && !prev.has(userId)) return prev
        const next = new Map(prev)
        if (value === null) next.delete(userId)
        else next.set(userId, value)
        return next
      })
    }
    socket.on(event, handler as never)
    return () => {
      socket.off(event, handler as never)
    }
  }, [event, read, selfId])

  // When the presence list changes, forget anyone who left, straight away in
  // this render (React's "adjust state when a prop changes" pattern). So if
  // they come back, an old cursor or selection of theirs can't reappear.
  const [lastPresent, setLastPresent] = useState(present)
  if (present !== lastPresent) {
    setLastPresent(present)
    if ([...byUser.keys()].some((id) => !present.has(id))) {
      setByUser(new Map([...byUser].filter(([id]) => present.has(id))))
    }
  }

  // Only people on the board right now (none while offline).
  return useMemo(() => new Map([...byUser].filter(([id]) => present.has(id))), [byUser, present])
}
