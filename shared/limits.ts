// Size limits, shared so the client never creates something the server would refuse.
// They keep one user (or one bug) from filling the server's memory or flooding everyone else.

export const LIMITS = {
  /** Points in one pen stroke. Longer strokes are split into several while drawing. */
  maxPenPoints: 5000,
  /** Characters in one text shape. */
  maxTextLength: 5000,
  /** How far from the origin anything may be placed or reach (px). */
  maxCoordinate: 1_000_000,
  maxStrokeWidth: 100,
  maxFontSize: 2000,
  /** Length of ids, colours and user ids. */
  maxStringLength: 100,
  /** Characters in a display name. */
  maxNameLength: 32,
  /** Characters in a board title. */
  maxTitleLength: 60,
  /**
   * Shapes in one live preview (drawing, moving, resizing, typing). Moving
   * more than this at once still works; others just see it when you let go.
   */
  maxLiveShapes: 200,
  /** Shapes on one board. */
  maxShapesPerBoard: 5000,
  /**
   * Size of one board, roughly in bytes of JSON. A board is one MongoDB
   * document, and a document can't exceed 16 MB: this keeps well clear of that.
   */
  maxBoardBytes: 8_000_000,
  /**
   * How far ahead of the server's clock a timestamp may be (ms). Clients sync
   * their clocks to the server, so anything well beyond this is a bug or a
   * cheat trying to win every clash.
   */
  maxClockAheadMs: 10_000,
} as const
