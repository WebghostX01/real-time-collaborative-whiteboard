// Every socket event, typed once for both directions. Socket.IO takes these
// maps as generics, so a misspelt event or a wrong payload is a compile error
// on the client AND the server.

import type { BoardAction } from './board.ts'
import type { PresenceUser } from './presence.ts'
import type { Shape } from './types.ts'

/** The payload of a board action as it travels: the action minus its `type`, which is the event name. */
type Payload<T extends BoardAction['type']> = Omit<Extract<BoardAction, { type: T }>, 'type'>

export interface JoinPayload {
  boardId: string
  /** Who is joining: one id per browser tab. */
  userId: string
  /** Display name shown on their avatar and cursor. */
  name: string
  /** The colour they had before (after a refresh or reconnect). The server keeps it if it's free. */
  color?: string
}

export interface PresencePayload {
  /** Everyone on the board right now, including the receiver. */
  users: PresenceUser[]
}

export interface BoardStatePayload {
  shapes: Shape[]
  title: string
  /** The server's clock (ms) when it replied, so clients can line their clocks up with it. */
  serverTime: number
}

/** Changes to the board travel the same way in both directions. */
interface BoardChangeEvents {
  'shape:add': (payload: Payload<'shape:add'>) => void
  'shape:update': (payload: Payload<'shape:update'>) => void
  'shape:delete': (payload: Payload<'shape:delete'>) => void
  'board:clear': () => void
}

export interface ClientToServerEvents extends BoardChangeEvents {
  'board:join': (payload: JoinPayload) => void
  /** Rename yourself. */
  'user:update': (payload: { name: string }) => void
  /** Where your pointer is on the board, or null when it leaves. Sent ~20 times a second at most. */
  'cursor:move': (payload: { point: [number, number] | null }) => void
  /** The shapes you have selected (empty when nothing is). */
  'selection:change': (payload: { ids: string[] }) => void
  /**
   * What you're doing right now, before it's committed: the shape you're
   * drawing or typing, or the shapes you're moving or resizing, as they look
   * at this moment. Empty when you finish or cancel.
   */
  'draft:update': (payload: { shapes: Shape[] }) => void
}

export interface ServerToClientEvents extends BoardChangeEvents {
  'board:state': (payload: BoardStatePayload) => void
  /**
   * The board has been saved to the database, including the first `through`
   * changes this connection sent. A tab shows "Saved" once `through` has
   * caught up with the number of changes it sent.
   */
  'board:saved': (payload: { through: number }) => void
  /** Someone renamed the board. */
  'board:title': (payload: { title: string }) => void
  /** Sent to everyone on a board whenever someone joins, leaves or renames. */
  'presence:update': (payload: PresencePayload) => void
  // Live activity: the same events, stamped by the server with who sent them.
  'cursor:move': (payload: { userId: string; point: [number, number] | null }) => void
  'selection:change': (payload: { userId: string; ids: string[] }) => void
  'draft:update': (payload: { userId: string; shapes: Shape[] }) => void
}

/** What the server remembers about each connection. */
export interface SocketData {
  boardId?: string
  userId?: string
  name?: string
  color?: string
  /** How many board changes this connection has sent (counted on arrival, valid or not). */
  changes?: number
}

/** The board actions that can be sent as socket events (board:state only ever comes from the server). */
export type SyncableAction = Exclude<BoardAction, { type: 'board:state' }>

/**
 * Sends a board action as its socket event. A switch rather than
 * `emit(action.type, ...)` so TypeScript checks each event's payload.
 * Works for a client socket and for a server broadcast alike.
 */
export function emitAction(target: { emit: (...args: never[]) => unknown }, action: SyncableAction): void {
  // bind: emit is a method, it needs its socket as `this`.
  const emit = target.emit.bind(target) as EmitFn
  switch (action.type) {
    case 'shape:add':
      return void emit('shape:add', action.index === undefined ? { shape: action.shape } : { shape: action.shape, index: action.index })
    case 'shape:update':
      return void emit('shape:update', { id: action.id, changes: action.changes, updatedAt: action.updatedAt, updatedBy: action.updatedBy })
    case 'shape:delete':
      return void emit('shape:delete', { id: action.id })
    case 'board:clear':
      return void emit('board:clear')
  }
}

type EmitFn = <E extends keyof BoardChangeEvents>(event: E, ...args: Parameters<BoardChangeEvents[E]>) => unknown
