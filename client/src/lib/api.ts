import type { BoardSummary } from '@shared/boardMeta'
import { serverUrl } from './socket'

/** An error from the API, with its HTTP status (0 when the server couldn't be reached). */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Calls the REST API on the same server as the socket, and returns its JSON. Gives up after `timeoutMs`. */
async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 15_000): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${serverUrl()}/api/boards${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init.headers },
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    throw new ApiError(0, 'Could not reach the server.')
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new ApiError(res.status, body.error ?? `Request failed (${res.status}).`)
  return body as T
}

/**
 * Creates a board on the server and returns its summary (including its new id).
 * Short timeout: if the server is asleep, the caller makes the id itself rather
 * than leaving you staring at a spinner; the board is created when you join.
 */
export const createBoard = (title?: string) =>
  request<BoardSummary>('', { method: 'POST', body: JSON.stringify(title === undefined ? {} : { title }) }, 4000)

/**
 * Pokes the server so a sleeping free-tier instance starts waking up while
 * you're still on the home page. Fire and forget: the result doesn't matter.
 */
export function wakeServer(): void {
  try {
    // no-cors: the request still reaches (and wakes) the server; we never read the reply.
    fetch(`${serverUrl()}/health`, { mode: 'no-cors', signal: AbortSignal.timeout(60_000) }).catch(() => {})
  } catch {
    // no server configured: nothing to wake
  }
}

export const getBoardSummary = (id: string) => request<BoardSummary>(`/${id}`)

export const renameBoard = (id: string, title: string) =>
  request<BoardSummary>(`/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) })
