import { TEXT_LINE_HEIGHT } from './tools'

let context: CanvasRenderingContext2D | null = null

/**
 * Measures multi-line text in the board's font (semibold, as drawn), using an
 * offscreen canvas. Called once when text is committed; the result is stored
 * on the shape, so nothing needs measuring at render time.
 */
export function measureText(text: string, fontSize: number): { width: number; height: number } {
  const lines = text.split('\n')
  const height = Math.ceil(lines.length * fontSize * TEXT_LINE_HEIGHT)

  context ??= document.createElement('canvas').getContext('2d')
  if (!context) {
    // No canvas available (shouldn't happen in a browser): estimate instead.
    const longest = Math.max(...lines.map((l) => l.length))
    return { width: Math.ceil(longest * fontSize * 0.6), height }
  }

  // Same font the SVG uses, read from the page so it follows the design tokens.
  context.font = `600 ${fontSize}px ${getComputedStyle(document.body).fontFamily}`
  const width = Math.max(...lines.map((line) => context!.measureText(line).width))
  return { width: Math.ceil(width), height }
}
