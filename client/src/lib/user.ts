import { createId } from './id'

const KEY = 'inkroom:user-id'

/**
 * An id for this browser tab, used as `updatedBy` on every change.
 * sessionStorage gives each tab its own id (two tabs are two "people", which
 * is exactly how you test multiplayer) and keeps it across a refresh.
 */
export function getUserId(): string {
  let id = sessionStorage.getItem(KEY)
  if (!id) {
    id = createId()
    sessionStorage.setItem(KEY, id)
  }
  return id
}
