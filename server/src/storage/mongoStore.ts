import { MongoClient, type Collection } from 'mongodb'
import type { Shape } from '../../../shared/types.ts'
import { isShape } from '../../../shared/validate.ts'
import { DEFAULT_TITLE, type BoardStore, type StoredBoard } from './types.ts'

/** How a board looks in MongoDB: one document per board, the board id as `_id`. */
interface BoardDocument {
  _id: string
  title: string
  shapes: Shape[]
  createdAt: Date
  updatedAt: Date
}

/**
 * Boards in MongoDB. A board is always loaded and saved whole, so one
 * document per board is the simplest fit: one read to open it, one write to
 * save it. Shapes are checked with the same `isShape` as every socket event,
 * on the way out of the database too: a bad document can't break a board.
 */
export class MongoStore implements BoardStore {
  readonly kind = 'mongodb'
  // Plain fields, not constructor shorthand: Node runs this file's TypeScript directly,
  // and it only accepts syntax it can simply erase.
  private client: MongoClient
  private boards: Collection<BoardDocument>

  private constructor(client: MongoClient, boards: Collection<BoardDocument>) {
    this.client = client
    this.boards = boards
  }

  /** Connects and checks the database answers, so a wrong URI fails at startup, not on first save. */
  static async connect(uri: string, dbName: string): Promise<MongoStore> {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000, appName: 'inkroom' })
    await client.connect()
    const db = client.db(dbName)
    await db.command({ ping: 1 })
    return new MongoStore(client, db.collection<BoardDocument>('boards'))
  }

  async load(id: string): Promise<StoredBoard | null> {
    const doc = await this.boards.findOne({ _id: id })
    if (!doc) return null
    return {
      id: doc._id,
      title: typeof doc.title === 'string' && doc.title ? doc.title : DEFAULT_TITLE,
      shapes: Array.isArray(doc.shapes) ? doc.shapes.filter(isShape) : [],
      createdAt: doc.createdAt instanceof Date ? doc.createdAt.getTime() : Date.now(),
      updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.getTime() : Date.now(),
    }
  }

  async save(board: StoredBoard): Promise<void> {
    // Replace the whole document (or create it): the server's copy is the source of truth.
    await this.boards.replaceOne(
      { _id: board.id },
      {
        title: board.title,
        shapes: board.shapes,
        createdAt: new Date(board.createdAt),
        updatedAt: new Date(board.updatedAt),
      },
      { upsert: true },
    )
  }

  async close(): Promise<void> {
    await this.client.close()
  }
}
