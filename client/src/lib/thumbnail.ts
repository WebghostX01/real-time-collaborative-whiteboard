import type { Shape } from '@shared/types'
import type { Box } from './geometry'
import { getBounds, unionBoxes } from './hitTest'

/** The smallest area a miniature shows, so one tiny shape doesn't fill the whole card. */
const MIN_SIZE = 400

/**
 * The part of the board to show in a miniature: everything on it, with some
 * margin, widened to the card's shape (`aspect` = width / height) so
 * nothing is stretched. Null for an empty board.
 */
export function thumbnailView(shapes: Shape[], aspect: number): Box | null {
  const bounds = unionBoxes(shapes.map(getBounds))
  if (!bounds) return null
  const margin = Math.max(bounds.width, bounds.height) * 0.08 + 16
  let width = Math.max(bounds.width + margin * 2, MIN_SIZE)
  let height = Math.max(bounds.height + margin * 2, MIN_SIZE / aspect)
  // Widen whichever side is short, so the view matches the card's proportions.
  if (width / height < aspect) width = height * aspect
  else height = width / aspect
  const cx = bounds.x + bounds.width / 2
  const cy = bounds.y + bounds.height / 2
  return { x: cx - width / 2, y: cy - height / 2, width, height }
}
