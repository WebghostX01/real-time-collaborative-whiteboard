/**
 * Server time, for every timestamp this app creates.
 *
 * Last-write-wins compares `updatedAt` timestamps, but every device's clock is
 * a little off. A laptop running two minutes fast would "win" every clash for
 * two minutes. So we line our clock up with the server's:
 *
 *   we ask at `sentAt`, the server answers with `serverTime`, we hear back at `receivedAt`.
 *   The server most likely read its clock halfway through that round trip,
 *   so: offset = serverTime - (sentAt + receivedAt) / 2
 *
 * Then every timestamp is Date.now() + offset: server time, give or take
 * half the network delay.
 */
export function estimateOffset(sentAt: number, serverTime: number, receivedAt: number): number {
  return serverTime - (sentAt + receivedAt) / 2
}

let offset = 0

/** The current time on the server's clock (ms). Use this instead of Date.now() for anything synced. */
export function now(): number {
  return Math.round(Date.now() + offset)
}

/** Updates the offset from one request/reply round trip. */
export function syncClock(sentAt: number, serverTime: number, receivedAt = Date.now()): void {
  offset = estimateOffset(sentAt, serverTime, receivedAt)
}
