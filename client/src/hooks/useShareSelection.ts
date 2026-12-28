import { useEffect, useRef } from 'react'
import type { PresenceUser } from '@shared/presence'
import { sendSelection } from '../lib/live'

/**
 * Tells everyone else which shapes you have selected, whenever that changes.
 * Selections aren't stored on the server, so when someone new appears (or you
 * reconnect and everyone reappears) your current selection is sent again for them.
 */
export function useShareSelection(selectedIds: string[], users: PresenceUser[]): void {
  // The latest selection, for the effects below (updated after each render, before they run).
  const ids = useRef(selectedIds)
  useEffect(() => {
    ids.current = selectedIds
  })
  const sent = useRef('')
  const key = selectedIds.join(',')

  useEffect(() => {
    if (key === sent.current) return
    sent.current = key
    sendSelection(ids.current)
  }, [key])

  const known = useRef(new Set<string>())
  useEffect(() => {
    const someoneNew = users.some((u) => !known.current.has(u.id))
    known.current = new Set(users.map((u) => u.id))
    if (someoneNew && ids.current.length > 0) sendSelection(ids.current)
  }, [users])
}
