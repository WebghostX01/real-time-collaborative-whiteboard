import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { emitAction, type ServerToClientEvents } from '@shared/events'
import type { Shape } from '@shared/types'
import { parseShapes } from '@shared/validate'
import { syncClock } from '../lib/clock'
import { getName, getPreferredColor } from '../lib/identity'
import { createSaveTracker } from '../lib/saveTracker'
import { getSocket } from '../lib/socket'
import type { BoardAction } from '../store/boardReducer'
import type { OutboxItem } from '../store/history'

export type ConnectionStatus = 'connecting' | 'connected' | 'offline'

/** The server events this hook handles. Presence and cursors have hooks of their own. */
type BoardEvent = 'board:state' | 'board:saved' | 'shape:add' | 'shape:update' | 'shape:delete' | 'board:clear'

interface SyncOptions {
  boardId: string
  userId: string
  outbox: OutboxItem[]
  applyRemote: (action: BoardAction) => void
  reset: (shapes: Shape[]) => void
}

/**
 * Keeps one board in sync with the server:
 *  - joins the board's room when connected, and again after every reconnect
 *  - applies other people's changes through `applyRemote` (never sent back out)
 *  - sends new outbox items (our own changes) to the server
 */
export function useBoardSync({ boardId, userId, outbox, applyRemote, reset }: SyncOptions) {
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [tracker] = useState(createSaveTracker)
  const saveState = useSyncExternalStore(tracker.subscribe, tracker.getState)
  /** True once the server has answered our join with the board: only then are changes sent. */
  const joined = useRef(false)

  useEffect(() => {
    const socket = getSocket()

    // 'connect' fires on the first connection AND on every reconnect: (re)join
    // each time, and the server answers with the full board and its clock.
    // Only the reply to a join is a clean round trip for clock syncing: a
    // board:state the server sends later (to resync us) arrives at any time.
    let joinSentAt: number | null = null
    const onConnect = () => {
      setStatus('connected')
      joined.current = false
      tracker.reset() // the server counts this connection's changes from zero too
      joinSentAt = Date.now()
      // Name and colour are read at join time, so a rename made while offline goes out on reconnect.
      socket.emit('board:join', { boardId, userId, name: getName(), color: getPreferredColor() })
    }
    // `active` means Socket.IO is still trying to reconnect by itself.
    const onDisconnect = () => setStatus(socket.active ? 'connecting' : 'offline')

    const handlers: { [E in BoardEvent]: ServerToClientEvents[E] } = {
      'board:state': ({ shapes, serverTime }) => {
        if (joinSentAt !== null) {
          syncClock(joinSentAt, serverTime) // from now on, our timestamps are in server time
          joinSentAt = null
          joined.current = true
        }
        // The server is the source of truth; check its data anyway rather than trust it blindly.
        reset(parseShapes(shapes))
      },
      'board:saved': ({ through }) => tracker.saved(through),
      'shape:add': ({ shape, index }) => applyRemote({ type: 'shape:add', shape, index }),
      'shape:update': ({ id, changes, updatedAt, updatedBy }) => applyRemote({ type: 'shape:update', id, changes, updatedAt, updatedBy }),
      'shape:delete': ({ id }) => applyRemote({ type: 'shape:delete', id }),
      'board:clear': () => applyRemote({ type: 'board:clear' }),
    }

    socket.on('connect', onConnect)
    socket.on('disconnect', onDisconnect)
    socket.on('connect_error', onDisconnect)
    for (const [event, handler] of Object.entries(handlers)) socket.on(event as BoardEvent, handler as never)

    if (socket.connected) onConnect()
    else socket.connect()

    // Cleanup: remove exactly the listeners we added. React StrictMode mounts
    // twice in development; without this, every event would be handled twice.
    return () => {
      socket.off('connect', onConnect)
      socket.off('disconnect', onDisconnect)
      socket.off('connect_error', onDisconnect)
      for (const [event, handler] of Object.entries(handlers)) socket.off(event as BoardEvent, handler as never)
      socket.disconnect()
    }
  }, [boardId, userId, applyRemote, reset, tracker])

  // Send what's new in the outbox. Anything already there when the board
  // opened was sent in an earlier session, so start counting from its end.
  const sentSeq = useRef(outbox.at(-1)?.seq ?? 0)
  useEffect(() => {
    const fresh = outbox.filter((item) => item.seq > sentSeq.current)
    if (fresh.length === 0) return
    sentSeq.current = fresh[fresh.length - 1].seq

    const socket = getSocket()
    // While offline, or before the server has sent the board, changes stay
    // local only: the server's board replaces ours when it arrives.
    // (Phase 5 will keep offline changes and replay them.)
    if (!socket.connected || !joined.current) return
    let count = 0
    for (const { action } of fresh) {
      if (action.type === 'board:state') continue
      emitAction(socket, action)
      count++
    }
    tracker.sent(count)
  }, [outbox, tracker])

  return { status, saveState }
}
