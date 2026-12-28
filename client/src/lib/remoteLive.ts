import type { Shape } from '@shared/types'

/**
 * Sorts other people's live previews into two kinds:
 *  - edits: shapes already on the board that someone is moving, resizing or
 *    retyping. On screen they REPLACE the board's version, so you watch the
 *    shape itself move.
 *  - added: shapes that don't exist yet (being drawn or typed). They're drawn
 *    on top, faded, until the finished shape arrives with the same id.
 */
export function splitRemoteLive(byUser: ReadonlyMap<string, Shape[]>, boardIds: ReadonlySet<string>) {
  const edits = new Map<string, Shape>()
  const added: { key: string; shape: Shape }[] = []
  for (const [userId, shapes] of byUser) {
    for (const shape of shapes) {
      if (boardIds.has(shape.id)) edits.set(shape.id, shape)
      else added.push({ key: `${userId}:${shape.id}`, shape })
    }
  }
  return { edits, added }
}
