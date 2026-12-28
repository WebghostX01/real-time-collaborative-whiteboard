import type { Box } from './geometry'

interface Size {
  width: number
  height: number
}

/** Space between the selection and the bar (px). */
const GAP = 10
/** Never closer than this to the screen's edge (px). */
const EDGE = 8
/**
 * Room kept free at the top and bottom of the screen, where the floating
 * toolbars live, so the bar never hides underneath them.
 */
export const RESERVED_TOP = 72
export const RESERVED_BOTTOM = 80

/**
 * Where the selection's action bar goes: centred just above the selection,
 * or just below it when there's no room above, and always fully on screen.
 */
export function actionBarPosition(selection: Box, view: Size, bar: Size): { x: number; y: number; placement: 'above' | 'below' } {
  const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), Math.max(min, max))

  const x = clamp(selection.x + selection.width / 2 - bar.width / 2, EDGE, view.width - bar.width - EDGE)

  const above = selection.y - GAP - bar.height
  if (above >= RESERVED_TOP) return { x, y: above, placement: 'above' }

  // No room above: go below, but stay clear of the bottom toolbar area.
  const below = selection.y + selection.height + GAP
  return { x, y: clamp(below, RESERVED_TOP, view.height - RESERVED_BOTTOM - bar.height), placement: 'below' }
}
