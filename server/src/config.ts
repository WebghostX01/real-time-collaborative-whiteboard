import { LIMITS } from '../../shared/limits.ts'

// All settings come from environment variables (a .env file locally, the host's
// settings in production), so no secret or URL is ever hardcoded.

const isProduction = process.env.NODE_ENV === 'production'

/**
 * Which websites may connect. In production: a comma-separated list in
 * CLIENT_ORIGIN (your Netlify/Vercel URL). In development, any origin is
 * allowed, so testing from your phone over Wi-Fi just works.
 */
function clientOrigin(): string[] | true {
  const list = process.env.CLIENT_ORIGIN?.split(',').map((o) => o.trim()).filter(Boolean)
  if (list && list.length > 0) return list
  if (isProduction) throw new Error('CLIENT_ORIGIN must be set in production (e.g. https://inkroom.netlify.app)')
  return true
}

export const config = {
  port: Number(process.env.PORT ?? 3001),
  clientOrigin: clientOrigin(),
  /** Largest socket message accepted, in bytes. Stops one giant payload from hogging the server. */
  maxMessageBytes: 1_000_000,
  /** Shapes allowed on one board (a setting, so tests can use a small number). */
  maxShapesPerBoard: Number(process.env.MAX_SHAPES_PER_BOARD ?? LIMITS.maxShapesPerBoard),
  /** MongoDB connection string. Without one, boards are kept in memory (fine for development). */
  mongoUri: process.env.MONGODB_URI || null,
  mongoDb: process.env.MONGODB_DB || 'inkroom',
  /** Save a board this long after it goes quiet... */
  saveDelayMs: 2000,
  /** ...and at least this often while people keep drawing. */
  maxSaveWaitMs: 10_000,
  maxBoardBytes: LIMITS.maxBoardBytes,
  /** REST API: requests per minute per address. */
  apiRateLimit: { max: 60, windowMs: 60_000 },
  isProduction,
}
