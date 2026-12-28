import { useCallback, useEffect, useState } from 'react'
import type { PresenceUser } from '@shared/presence'
import { cleanName, isPresenceColor } from '@shared/presence'
import { getName, getPreferredColor, setName, setPreferredColor } from '../lib/identity'
import { getSocket } from '../lib/socket'

/** Keeps only well-formed entries: data from the network is checked, even from our own server. */
function parseUsers(raw: unknown): PresenceUser[] {
  if (!Array.isArray(raw)) return []
  const users: PresenceUser[] = []
  for (const item of raw) {
    const u = item as Partial<PresenceUser> | null
    const name = cleanName(u?.name)
    if (typeof u?.id === 'string' && name && isPresenceColor(u.color)) users.push({ id: u.id, name, color: u.color })
  }
  return users
}

/**
 * Who's on the board with you, and your own name and colour.
 * The server sends the full list whenever someone joins, leaves or renames,
 * so there's nothing to merge: the latest list is the truth.
 */
export function usePresence(userId: string) {
  const [users, setUsers] = useState<PresenceUser[]>([])
  const [name, setNameState] = useState(getName)
  const [color, setColor] = useState(getPreferredColor)

  useEffect(() => {
    const socket = getSocket()
    const onPresence = ({ users: raw }: { users: unknown }) => {
      const list = parseUsers(raw)
      setUsers(list)
      const me = list.find((u) => u.id === userId)
      if (me) {
        setColor(me.color)
        setPreferredColor(me.color) // ask for it back after a refresh
      }
    }
    // Offline, the list goes stale: clear it, so everyone reappears fresh on reconnect.
    const onDisconnect = () => setUsers([])
    socket.on('presence:update', onPresence)
    socket.on('disconnect', onDisconnect)
    return () => {
      socket.off('presence:update', onPresence)
      socket.off('disconnect', onDisconnect)
    }
  }, [userId])

  /** Renames you everywhere. Returns false if the name isn't usable. */
  const rename = useCallback(
    (input: string): boolean => {
      const next = setName(input)
      if (!next) return false
      setNameState(next)
      // Show it straight away; the server's next list confirms it.
      setUsers((list) => list.map((u) => (u.id === userId ? { ...u, name: next } : u)))
      // While offline, the next join carries the new name instead.
      const socket = getSocket()
      if (socket.connected) socket.emit('user:update', { name: next })
      return true
    },
    [userId],
  )

  return { users, name, color, rename }
}
