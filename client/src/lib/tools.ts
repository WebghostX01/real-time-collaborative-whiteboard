import { Circle, MousePointer2, Pencil, Slash, Square, Type, type LucideIcon } from 'lucide-react'

/**
 * Every tool is described ONCE here. The toolbar, keyboard shortcuts,
 * tooltips and cursors all read from this list, so they can't drift apart.
 */
export type Tool = 'select' | 'pen' | 'rect' | 'ellipse' | 'line' | 'text'

/** Tools that create shapes (everything except select). */
export type DrawTool = Exclude<Tool, 'select'>

/** Tools you use by dragging out a box or line. */
export type DragTool = Extract<Tool, 'rect' | 'ellipse' | 'line'>

export interface ToolDef {
  id: Tool
  label: string
  /** Single key that selects this tool. */
  shortcut: string
  icon: LucideIcon
  /** CSS cursor shown over the canvas. */
  cursor: string
}

export const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Select', shortcut: 'V', icon: MousePointer2, cursor: 'default' },
  { id: 'pen', label: 'Pen', shortcut: 'P', icon: Pencil, cursor: 'crosshair' },
  { id: 'rect', label: 'Rectangle', shortcut: 'R', icon: Square, cursor: 'crosshair' },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'E', icon: Circle, cursor: 'crosshair' },
  { id: 'line', label: 'Line', shortcut: 'L', icon: Slash, cursor: 'crosshair' },
  { id: 'text', label: 'Text', shortcut: 'T', icon: Type, cursor: 'text' },
]

export const isDragTool = (tool: Tool): tool is DragTool =>
  tool === 'rect' || tool === 'ellipse' || tool === 'line'

/**
 * A curated palette, chosen to read well on the light board and to look
 * good next to each other. Keys 1–7 pick them in order.
 */
export const COLORS = [
  { name: 'Ink', value: '#18181b' },
  { name: 'Slate', value: '#64748b' },
  { name: 'Red', value: '#e5484d' },
  { name: 'Orange', value: '#f76b15' },
  { name: 'Green', value: '#30a46c' },
  { name: 'Blue', value: '#0090ff' },
  { name: 'Violet', value: '#8e4ec6' },
] as const

/** Stroke widths, each with a matching font size for text. */
export const WIDTHS = [
  { name: 'Thin', value: 2, fontSize: 20 },
  { name: 'Medium', value: 4, fontSize: 28 },
  { name: 'Thick', value: 8, fontSize: 40 },
] as const

export function fontSizeFor(strokeWidth: number): number {
  return WIDTHS.find((w) => w.value === strokeWidth)?.fontSize ?? WIDTHS[1].fontSize
}

/** Line height for text, as a multiple of font size. Shared by the editor and the SVG. */
export const TEXT_LINE_HEIGHT = 1.25
