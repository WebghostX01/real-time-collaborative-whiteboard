/**
 * Passing on a stream of "latest state" messages (a cursor position, a live
 * preview) without flooding anyone, and without ever losing the LAST one.
 *
 * - At most one message per `minIntervalMs` goes out. One that arrives too
 *   soon is held, and sent when the interval is up; if newer ones arrive
 *   meanwhile, only the newest is kept. Over a real network, messages sent
 *   50 ms apart can arrive 2 ms apart, so dropping "too soon" ones would
 *   often drop the final position.
 * - In-between messages are sent `reliable: false` (Socket.IO volatile: fine
 *   to drop when a connection is busy). Once things go quiet for `settleMs`,
 *   the newest one is sent again reliably, so where someone stopped always
 *   arrives.
 */
export interface LiveRelayOptions {
  minIntervalMs: number
  settleMs: number
}

export function createLiveRelay<P>(send: (payload: P, reliable: boolean) => void, { minIntervalMs, settleMs }: LiveRelayOptions) {
  let lastSentAt = -Infinity
  let latest: P | null = null
  let pending: P | null = null
  let flushTimer: ReturnType<typeof setTimeout> | null = null
  let settleTimer: ReturnType<typeof setTimeout> | null = null

  function sendNow(payload: P): void {
    lastSentAt = Date.now()
    send(payload, false)
    if (settleTimer) clearTimeout(settleTimer)
    settleTimer = setTimeout(() => {
      settleTimer = null
      if (latest !== null) send(latest, true)
    }, settleMs)
  }

  function clearTimers(): void {
    if (flushTimer) clearTimeout(flushTimer)
    if (settleTimer) clearTimeout(settleTimer)
    flushTimer = settleTimer = null
    pending = null
  }

  return {
    /** A new latest state. */
    push(payload: P): void {
      latest = payload
      const wait = minIntervalMs - (Date.now() - lastSentAt)
      if (wait <= 0 && flushTimer === null) return sendNow(payload)
      pending = payload
      flushTimer ??= setTimeout(() => {
        flushTimer = null
        if (pending !== null) {
          const p = pending
          pending = null
          sendNow(p)
        }
      }, Math.max(wait, 0))
    },
    /** The stream ended ("left the board", "done drawing"): drop anything waiting and send this reliably. */
    stop(final: P): void {
      clearTimers()
      latest = null
      send(final, true)
    },
    /** Forget everything without sending (disconnect, switching boards). */
    reset(): void {
      clearTimers()
      latest = null
    },
  }
}
