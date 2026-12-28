import { TOOLS, type Tool } from './tools'

/**
 * Inkroom's own cursors. One arrow shape is shared by your pointer and by
 * everyone else's live cursors, so they read as one family.
 *
 * The arrow: a tailless pointer whose tip is at (4, 4). The white outline
 * with round joins softens the corners and keeps it visible on any colour.
 */
export const ARROW_PATH = 'M4 4 L20 10.5 L12.5 12.5 L10.5 20 Z'
/** Where the arrow's tip is inside its 24×24 box. */
export const ARROW_TIP = 4

const INK = '#18181b'

/** A CSS cursor value from an SVG, with a built-in cursor to fall back on. */
export function svgCursor(svg: string, hotX: number, hotY: number, fallback: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hotX} ${hotY}, ${fallback}`
}

/** The select tool's arrow: ink with a white outline and a soft shadow. */
export const ARROW_CURSOR = svgCursor(
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">` +
    `<path d="${ARROW_PATH}" transform="translate(0.6 1.2)" fill="#000" fill-opacity="0.22" stroke="#000" stroke-opacity="0.22" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="${ARROW_PATH}" fill="${INK}" stroke="#fff" stroke-width="1.75" stroke-linejoin="round"/>` +
    `</svg>`,
  ARROW_TIP,
  ARROW_TIP,
  'default',
)

/** Shape tools: a crosshair with a gap in the middle, so you can see exactly where you start. */
export const CROSSHAIR_CURSOR = (() => {
  const lines = 'M12 3v6M12 15v6M3 12h6M15 12h6'
  return svgCursor(
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">` +
      `<path d="${lines}" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>` +
      `<path d="${lines}" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>` +
      `<circle cx="12" cy="12" r="1.6" fill="${INK}" stroke="#fff" stroke-width="1"/>` +
      `</svg>`,
    12,
    12,
    'crosshair',
  )
})()

/** Smallest and largest pen-cursor dot (px), so it stays visible and never gets huge. */
export const PEN_CURSOR_MIN = 4
export const PEN_CURSOR_MAX = 20

/**
 * The pen: a dot in the colour and size you'll draw with, so you see the
 * stroke before you make it. A white ring and a faint dark edge keep it
 * visible on any background.
 */
export function penCursor(color: string, strokeWidth: number): string {
  // Ink is drawn at twice the width setting (see ShapeView), so the dot matches the stroke.
  const d = Math.min(PEN_CURSOR_MAX, Math.max(PEN_CURSOR_MIN, strokeWidth * 2))
  const size = Math.ceil(d + 6)
  const c = size / 2
  return svgCursor(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
      `<circle cx="${c}" cy="${c}" r="${d / 2 + 1.5}" fill="none" stroke="#000" stroke-opacity="0.3" stroke-width="1"/>` +
      `<circle cx="${c}" cy="${c}" r="${d / 2}" fill="${color}" stroke="#fff" stroke-width="1.5"/>` +
      `</svg>`,
    Math.round(c),
    Math.round(c),
    'crosshair',
  )
}

/** The cursor for a tool when nothing more specific (a handle, a shape) is under the pointer. */
export function toolCursor(tool: Tool, color: string, strokeWidth: number): string {
  switch (tool) {
    case 'select':
      return ARROW_CURSOR
    case 'pen':
      return penCursor(color, strokeWidth)
    case 'rect':
    case 'ellipse':
    case 'line':
      return CROSSHAIR_CURSOR
    default:
      return TOOLS.find((t) => t.id === tool)?.cursor ?? 'default' // text keeps the familiar I-beam
  }
}
