import express, { type ErrorRequestHandler } from 'express'
import { cleanTitle, DEFAULT_TITLE } from '../../../shared/boardMeta.ts'
import { isBoardId } from '../../../shared/validate.ts'
import type { Boards } from '../boards.ts'
import { rateLimit, type RateLimitOptions } from '../rateLimit.ts'
import type { InkroomServer } from '../sockets/board.ts'

/**
 * The REST API, under /api/boards. Shapes travel over the socket; these
 * routes are for everything around a board: creating one, reading its
 * title and size for the home page, and renaming it.
 *
 *   POST  /api/boards        create a board        -> 201 { id, title, ... }
 *   GET   /api/boards/:id    describe a board      -> 200 summary | 404
 *   PATCH /api/boards/:id    rename { title }      -> 200 summary | 400 | 404
 */
export function boardsRouter(boards: Boards, io: InkroomServer, limits: RateLimitOptions) {
  const router = express.Router()
  router.use(express.json({ limit: '2kb' })) // a title is tiny: refuse anything bigger
  router.use(rateLimit(limits))

  router.post('/', async (req, res) => {
    const raw = (req.body as { title?: unknown } | undefined)?.title
    const title = raw === undefined ? DEFAULT_TITLE : cleanTitle(raw)
    if (!title) return void res.status(400).json({ error: 'A title must be 1 to 60 characters.' })
    res.status(201).json(await boards.create(title))
  })

  router.get('/:id', async (req, res) => {
    if (!isBoardId(req.params.id)) return void res.status(400).json({ error: 'Not a valid board id.' })
    const summary = await boards.summary(req.params.id)
    if (!summary) return void res.status(404).json({ error: 'No board with that id.' })
    res.json(summary)
  })

  router.patch('/:id', async (req, res) => {
    const id = req.params.id
    if (!isBoardId(id)) return void res.status(400).json({ error: 'Not a valid board id.' })
    const title = cleanTitle((req.body as { title?: unknown } | undefined)?.title)
    if (!title) return void res.status(400).json({ error: 'A title must be 1 to 60 characters.' })
    if (!(await boards.rename(id, title))) return void res.status(404).json({ error: 'No board with that id.' })
    // Everyone with the board open sees the new name straight away.
    io.to(id).emit('board:title', { title })
    res.json(await boards.summary(id))
  })

  // Bad JSON, a body that's too big, or anything unexpected: always answer in JSON.
  const onError: ErrorRequestHandler = (error: { status?: number; type?: string }, _req, res, _next) => {
    const status = error.status ?? 500
    if (status >= 500) console.error('API error:', error)
    res.status(status).json({ error: status === 413 ? 'Request too large.' : status === 400 ? 'Invalid request.' : 'Something went wrong.' })
  }
  router.use(onError)

  return router
}
