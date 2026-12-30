import { useCallback, useEffect, useState } from 'react'
import { cleanTitle, DEFAULT_TITLE } from '@shared/boardMeta'
import { renameBoard } from '../lib/api'
import { getRecentBoards, rememberBoard } from '../lib/recentBoards'
import { getSocket } from '../lib/socket'

/**
 * The board's title: arrives with the board, changes live when anyone renames
 * it, and is shown in the browser tab. Until the server answers, the title
 * you saw last time is shown, so the page doesn't flash "Untitled board".
 */
export function useBoardTitle(boardId: string) {
  const [title, setTitle] = useState(() => getRecentBoards().find((b) => b.id === boardId)?.title ?? DEFAULT_TITLE)

  useEffect(() => {
    const socket = getSocket()
    const onTitle = ({ title: raw }: { title: unknown }) => {
      const next = cleanTitle(raw)
      if (next) setTitle(next)
    }
    socket.on('board:state', onTitle)
    socket.on('board:title', onTitle)
    return () => {
      socket.off('board:state', onTitle)
      socket.off('board:title', onTitle)
    }
  }, [])

  // Remember the board for "Your boards", and name the browser tab after it.
  useEffect(() => {
    rememberBoard(boardId, title)
    document.title = `${title} · Inkroom`
  }, [boardId, title])
  useEffect(
    () => () => {
      document.title = 'Inkroom'
    },
    [],
  )

  /** Renames the board for everyone. Shown straight away; put back if the server refuses. */
  const rename = useCallback(
    async (input: string): Promise<boolean> => {
      const next = cleanTitle(input)
      if (!next) return false
      let previous = DEFAULT_TITLE
      setTitle((current) => {
        previous = current
        return next
      })
      try {
        await renameBoard(boardId, next)
        return true
      } catch {
        setTitle(previous)
        return false
      }
    },
    [boardId],
  )

  return { title, rename }
}
