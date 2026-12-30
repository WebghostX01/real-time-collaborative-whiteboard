import { cleanTitle } from '@shared/boardMeta'
import { isBoardId } from '@shared/validate'

/** A board you've opened in this browser, for "Your boards" on the home page. */
export interface RecentBoard {
  id: string
  title: string
  /** ms since epoch */
  visitedAt: number
}

const KEY = 'inkroom:recent-boards:v1'
/** Boards remembered at most, most recent first. */
export const MAX_RECENT = 24

/** Puts a board at the front of the list (updating it if it's already there), keeping at most `max`. */
export function upsertRecent(list: RecentBoard[], entry: RecentBoard, max = MAX_RECENT): RecentBoard[] {
  return [entry, ...list.filter((b) => b.id !== entry.id)].slice(0, max)
}

/** Checks each saved entry: this is data from storage, so anything malformed is dropped. */
export function parseRecent(raw: unknown): RecentBoard[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item) => {
    const b = item as Partial<RecentBoard> | null
    const title = cleanTitle(b?.title)
    return b && isBoardId(b.id) && title && typeof b.visitedAt === 'number' && Number.isFinite(b.visitedAt)
      ? [{ id: b.id, title, visitedAt: b.visitedAt }]
      : []
  })
}

export function getRecentBoards(): RecentBoard[] {
  try {
    return parseRecent(JSON.parse(localStorage.getItem(KEY) ?? '[]'))
  } catch {
    return []
  }
}

function save(list: RecentBoard[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // storage full or blocked: the list just isn't remembered
  }
}

/** Remembers that you opened a board (and what it's called), moving it to the front. */
export function rememberBoard(id: string, title: string): void {
  save(upsertRecent(getRecentBoards(), { id, title, visitedAt: Date.now() }))
}

/** Removes a board from YOUR list only. The board itself is untouched. */
export function forgetBoard(id: string): void {
  save(getRecentBoards().filter((b) => b.id !== id))
}
