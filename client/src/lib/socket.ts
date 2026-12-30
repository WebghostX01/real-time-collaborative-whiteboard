import { io, type Socket } from 'socket.io-client'
import type { ClientToServerEvents, ServerToClientEvents } from '@shared/events'

/** A socket that knows every event's name and payload, in both directions. */
export type InkroomSocket = Socket<ServerToClientEvents, ClientToServerEvents>

/**
 * Where the server lives. Set VITE_SOCKET_URL for production builds: a socket
 * URL hardcoded to localhost is the classic deploy bug. In development it
 * defaults to port 3001 on whatever host served the page, so opening the app
 * from your phone (http://192.168...:5173) still finds the server.
 */
export function serverUrl(): string {
  const fromEnv = import.meta.env.VITE_SOCKET_URL as string | undefined
  if (fromEnv) return fromEnv
  if (import.meta.env.DEV) return `${location.protocol}//${location.hostname}:3001`
  throw new Error('VITE_SOCKET_URL is not set: the app does not know where the server is.')
}

let socket: InkroomSocket | null = null

/**
 * The one socket for the whole app, created on first use. It doesn't connect
 * by itself: the board page connects when it opens and disconnects when it closes.
 */
export function getSocket(): InkroomSocket {
  socket ??= io(serverUrl(), { autoConnect: false })
  return socket
}
