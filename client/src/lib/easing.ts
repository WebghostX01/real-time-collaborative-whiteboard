/**
 * Moves `current` part of the way towards `target`, for a frame that took
 * `dtMs`. Exponential smoothing: the same motion whatever the frame rate,
 * because the step depends on elapsed time, not on the number of frames.
 *
 * Remote cursors arrive ~20 times a second; easing towards each new position
 * every frame turns those jumps into a smooth glide. `tauMs` is how quickly
 * it catches up: after `tauMs` it has covered about 63% of the gap.
 */
export function approach(current: number, target: number, dtMs: number, tauMs = 60): number {
  if (dtMs <= 0) return current
  const k = 1 - Math.exp(-dtMs / tauMs)
  return current + (target - current) * k
}
