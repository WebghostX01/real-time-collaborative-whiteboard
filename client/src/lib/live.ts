import { LIMITS } from '@shared/limits'
import type { Shape } from '@shared/types'
import { getSocket } from './socket'
import { throttle } from './throttle'

/**
 * Sending live activity: your cursor, the shape you're drawing, and your
 * selection. None of it is board data: it's never saved or undone.
 *
 * Cursors and drafts are throttled to one message every 50 ms (20 a second):
 * plenty for smooth motion on the other end, which eases between positions.
 * Nothing is sent while offline: live activity is only meaningful right now.
 */
export const LIVE_INTERVAL_MS = 50

function emitIfConnected(send: (socket: ReturnType<typeof getSocket>) => void) {
  const socket = getSocket()
  if (socket.connected) send(socket)
}

// One decimal is far more precise than a pointer, and keeps messages small.
const round = (n: number) => Math.round(n * 10) / 10

let cursorShown = false
const cursorThrottle = throttle((x: number, y: number) => {
  emitIfConnected((s) => s.emit('cursor:move', { point: [x, y] }))
}, LIVE_INTERVAL_MS)

/** Your pointer's position on the board, or null when it leaves the board. */
export function sendCursor(point: [number, number] | null): void {
  if (point) {
    cursorShown = true
    cursorThrottle.call(round(point[0]), round(point[1]))
    return
  }
  if (!cursorShown) return
  cursorShown = false
  cursorThrottle.cancel() // a late position must not bring the cursor back
  emitIfConnected((s) => s.emit('cursor:move', { point: null }))
}

let liveShown = false
const liveThrottle = throttle((shapes: Shape[]) => {
  emitIfConnected((s) => s.emit('draft:update', { shapes }))
}, LIVE_INTERVAL_MS)

/**
 * What you're doing right now, before it's committed: the shape you're
 * drawing or typing, or the shapes you're moving or resizing as they look at
 * this moment. Null when you finish or cancel. Too many shapes at once are
 * not previewed: others see them when you let go.
 */
export function sendLive(shapes: Shape[] | null): void {
  if (shapes && shapes.length > 0 && shapes.length <= LIMITS.maxLiveShapes) {
    liveShown = true
    liveThrottle.call(shapes)
    return
  }
  if (!liveShown) return
  liveShown = false
  liveThrottle.cancel() // a late preview must not reappear after the real change
  // Wait one tick: the real change (from the same render) is sent first, so
  // others get it before the preview disappears, and nothing jumps back.
  setTimeout(() => {
    if (!liveShown) emitIfConnected((s) => s.emit('draft:update', { shapes: [] }))
  }, 0)
}

/** The shapes you have selected. Not throttled: selections change rarely. */
export function sendSelection(ids: string[]): void {
  emitIfConnected((s) => s.emit('selection:change', { ids }))
}
