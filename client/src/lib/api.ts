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

/** Calls the REST API on the same server as the socket, and returns its JSON. */
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${serverUrl()}/api/boards${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init.headers },
    })
  } catch {
    throw new ApiError(0, 'Could not reach the server.')
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new ApiError(res.status, body.error ?? `Request failed (${res.status}).`)
  return body as T
}

/** Creates a board on the server and returns its summary (including its new id). */
export const createBoard = (title?: string) =>
  request<BoardSummary>('', { method: 'POST', body: JSON.stringify(title === undefined ? {} : { title }) })

export const getBoardSummary = (id: string) => request<BoardSummary>(`/${id}`)

export const renameBoard = (id: string, title: string) =>
  request<BoardSummary>(`/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) })
