/**
 * Calls `fn` at most once every `ms`. The first call goes out straight away;
 * calls in between are collapsed into one trailing call with the LATEST
 * arguments, so the final position of a cursor is never lost.
 */
export function throttle<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let last = -Infinity
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: A | null = null

  function run(args: A) {
    last = Date.now()
    fn(...args)
  }

  function call(...args: A) {
    const wait = ms - (Date.now() - last)
    if (wait <= 0 && timer === null) return run(args)
    pending = args
    timer ??= setTimeout(() => {
      timer = null
      if (pending) {
        const p = pending
        pending = null
        run(p)
      }
    }, Math.max(wait, 0))
  }

  /** Drops a waiting trailing call (e.g. when a "stopped" message replaces it). */
  function cancel() {
    if (timer !== null) clearTimeout(timer)
    timer = null
    pending = null
  }

  return { call, cancel }
}
