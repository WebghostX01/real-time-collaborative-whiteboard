export type SaveState = 'idle' | 'saving' | 'saved'

/**
 * Knows whether all of this tab's changes are in the database.
 *
 * It counts the changes this tab has sent since connecting; the server's
 * `board:saved` says how many of them are stored ("through"). Saved means
 * the server has confirmed every one. Because both sides count the same
 * messages in the same order, "Saved" is never shown early.
 *
 * A tiny store with subscribe/getSnapshot, so React reads it with
 * useSyncExternalStore.
 */
export function createSaveTracker() {
  let sent = 0
  let through = 0
  let everSent = false
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((listener) => listener())

  return {
    /** A new connection: both sides start counting from zero again. */
    reset() {
      sent = 0
      through = 0
      notify()
    },
    /** This tab sent `count` more changes. */
    sent(count: number) {
      if (count <= 0) return
      sent += count
      everSent = true
      notify()
    },
    /** The server confirmed the first `count` changes are stored. */
    saved(count: number) {
      if (!Number.isFinite(count) || count <= through) return
      through = Math.min(count, sent) // never more than we actually sent
      notify()
    },
    /** idle until this tab changes anything; then saving or saved. */
    getState(): SaveState {
      if (!everSent) return 'idle'
      return through >= sent ? 'saved' : 'saving'
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export type SaveTracker = ReturnType<typeof createSaveTracker>
