import type { PresenceUser } from '../../shared/presence.ts'

/**
 * Who's on which board, in memory. Keyed by connection (socket id), not by
 * user id: during a reconnect the same user can briefly have two connections,
 * and closing the old one must not remove them from the board.
 * Never saved: presence only means something while people are connected.
 */
const boards = new Map<string, Map<string, PresenceUser>>()

export function addPresence(boardId: string, socketId: string, user: PresenceUser): void {
  let board = boards.get(boardId)
  if (!board) boards.set(boardId, (board = new Map()))
  board.set(socketId, user)
}

export function removePresence(boardId: string, socketId: string): void {
  const board = boards.get(boardId)
  if (!board) return
  board.delete(socketId)
  if (board.size === 0) boards.delete(boardId) // empty boards don't linger in memory
}

export function renamePresence(boardId: string, socketId: string, name: string): void {
  const user = boards.get(boardId)?.get(socketId)
  if (user) user.name = name
}

/** Everyone on a board, once each, in the order they joined. */
export function usersOn(boardId: string): PresenceUser[] {
  const unique = new Map<string, PresenceUser>()
  for (const user of boards.get(boardId)?.values() ?? []) unique.set(user.id, { ...user })
  return [...unique.values()]
}

/** Colours in use on a board by anyone other than `userId`. */
export function colorsTaken(boardId: string, userId: string): string[] {
  return usersOn(boardId)
    .filter((u) => u.id !== userId)
    .map((u) => u.color)
}

/** For tests: forget everyone. */
export function resetPresence(): void {
  boards.clear()
}
