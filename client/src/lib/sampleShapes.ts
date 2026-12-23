import type { Point, Shape } from '@shared/types'

// Milestone 1: a hardcoded board to prove that "shapes are data".
// In milestone 2 this gets replaced by shapes you draw yourself.

/** A wavy stroke so the pen renderer has something to draw. */
const wave: Point[] = Array.from({ length: 40 }, (_, i) => [i * 8, Math.sin(i / 3) * 24])

const base = { updatedAt: 0, updatedBy: 'seed' }

export const sampleShapes: Shape[] = [
  { ...base, id: 'title', type: 'text', x: 120, y: 80, text: 'Shapes are data.', fontSize: 32, color: '#18181b', strokeWidth: 2 },
  { ...base, id: 'rect', type: 'rect', x: 120, y: 160, width: 220, height: 140, color: '#6366f1', strokeWidth: 3 },
  { ...base, id: 'ellipse', type: 'ellipse', x: 400, y: 160, width: 180, height: 140, color: '#f43f5e', strokeWidth: 3 },
  { ...base, id: 'line', type: 'line', x: 640, y: 300, width: 180, height: -140, color: '#10b981', strokeWidth: 4 },
  { ...base, id: 'pen', type: 'pen', x: 130, y: 380, points: wave, color: '#f59e0b', strokeWidth: 4 },
]
