import type { RequestHandler } from 'express'

export interface RateLimitOptions {
  /** Requests allowed per window, per client address. */
  max: number
  windowMs: number
}

/**
 * A small fixed-window rate limiter: each address gets `max` requests per
 * `windowMs`, then "429 Too Many Requests" until the window resets. Enough
 * to stop a script from creating thousands of boards; kept in memory, which
 * suits a single server.
 */
export function rateLimit({ max, windowMs }: RateLimitOptions): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>()
  let lastSweep = Date.now()

  return (req, res, next) => {
    const now = Date.now()
    // Forget expired windows now and then, so the map can't grow forever.
    if (now - lastSweep > windowMs) {
      for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key)
      lastSweep = now
    }

    const key = req.ip ?? 'unknown'
    let entry = hits.get(key)
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs }
      hits.set(key, entry)
    }
    entry.count++
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)))
      res.status(429).json({ error: 'Too many requests. Try again shortly.' })
      return
    }
    next()
  }
}
