import { LIMITS } from './limits.ts'
import { cleanText } from './text.ts'

/** What a board is called until someone names it. */
export const DEFAULT_TITLE = 'Untitled board'

/** A board title, tidied; null if empty or longer than the limit. */
export const cleanTitle = (v: unknown): string | null => cleanText(v, LIMITS.maxTitleLength)

/** What the REST API says about a board (no shapes: that's what the socket is for). */
export interface BoardSummary {
  id: string
  title: string
  shapeCount: number
  /** ms since epoch */
  createdAt: number
  updatedAt: number
}
