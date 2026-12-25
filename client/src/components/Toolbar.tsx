import { useEffect, useRef, useState } from 'react'
import { COLORS, TOOLS, WIDTHS, type Tool } from '../lib/tools'

interface ToolbarProps {
  tool: Tool
  color: string
  strokeWidth: number
  onTool: (tool: Tool) => void
  onColor: (color: string) => void
  onWidth: (width: number) => void
}

/** Tool buttons are 36px wide with a 4px gap, so the highlight moves 40px per slot. */
const TOOL_SLOT = 40

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

/** Hover/focus label with its keyboard shortcut. Desktop only: touch has no hover. */
function Tooltip({ label, shortcut }: { label: string; shortcut: string }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute top-full left-1/2 mt-2.5 hidden -translate-x-1/2 items-center gap-1.5 rounded-md bg-ink px-2 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100 group-hover:delay-300 group-focus-visible:opacity-100 sm:flex"
    >
      {label}
      <kbd className="rounded bg-white/15 px-1 font-sans text-[10px] leading-4">{shortcut}</kbd>
    </span>
  )
}

function Divider() {
  return <div aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line" />
}

function ColorPicker({ color, onColor }: Pick<ToolbarProps, 'color' | 'onColor'>) {
  return (
    <div className="flex items-center" role="group" aria-label="Colour">
      {COLORS.map((c, i) => {
        const active = c.value === color
        return (
          <button
            key={c.value}
            type="button"
            aria-label={c.name}
            aria-pressed={active}
            aria-keyshortcuts={String(i + 1)}
            onClick={() => onColor(c.value)}
            className={`group relative flex size-8 items-center justify-center rounded-full ${focusRing}`}
          >
            <span
              className={`size-5 rounded-full transition-transform duration-150 ${active ? 'scale-100' : 'scale-[0.8] group-hover:scale-100'}`}
              style={{
                backgroundColor: c.value,
                // A ring in the swatch's own colour marks the active one.
                outline: active ? `2px solid ${c.value}` : 'none',
                outlineOffset: 2,
              }}
            />
            <Tooltip label={c.name} shortcut={String(i + 1)} />
          </button>
        )
      })}
    </div>
  )
}

function WidthPicker({ color, strokeWidth, onWidth }: Pick<ToolbarProps, 'color' | 'strokeWidth' | 'onWidth'>) {
  const dotSize = { 2: 4, 4: 7, 8: 11 } as Record<number, number>
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Stroke width">
      {WIDTHS.map((w) => {
        const active = w.value === strokeWidth
        return (
          <button
            key={w.value}
            type="button"
            aria-label={w.name}
            aria-pressed={active}
            onClick={() => onWidth(w.value)}
            className={`flex size-8 items-center justify-center rounded-lg transition-colors ${
              active ? 'bg-black/[0.07]' : 'hover:bg-black/[0.04]'
            } ${focusRing}`}
          >
            <span className="rounded-full" style={{ width: dotSize[w.value], height: dotSize[w.value], backgroundColor: color }} />
          </button>
        )
      })}
    </div>
  )
}

/**
 * Floating toolbar. Top centre on desktop; on phones it sits at the bottom
 * within thumb reach, with colour and width tucked into a popover.
 */
export function Toolbar({ tool, color, strokeWidth, onTool, onColor, onWidth }: ToolbarProps) {
  const activeIndex = TOOLS.findIndex((t) => t.id === tool)
  const [styleOpen, setStyleOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // Close the phone style popover when tapping anywhere outside the toolbar.
  useEffect(() => {
    if (!styleOpen) return
    function onPointerDown(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setStyleOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [styleOpen])

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-10 flex justify-center px-4 sm:top-4 sm:bottom-auto">
      <div
        ref={ref}
        role="toolbar"
        aria-label="Drawing tools"
        className="pointer-events-auto relative flex items-center gap-1 rounded-2xl border border-line bg-surface/90 p-1.5 shadow-lg shadow-black/5 backdrop-blur-md"
      >
        {/* Tools, with a highlight that slides to the active one */}
        <div className="relative flex gap-1">
          <span
            aria-hidden
            className="absolute top-0 left-0 size-9 rounded-xl bg-accent shadow-sm shadow-accent/30 transition-transform duration-200 ease-out"
            style={{ transform: `translateX(${activeIndex * TOOL_SLOT}px)` }}
          />
          {TOOLS.map((t) => {
            const active = t.id === tool
            const Icon = t.icon
            return (
              <button
                key={t.id}
                type="button"
                aria-label={t.label}
                aria-pressed={active}
                aria-keyshortcuts={t.shortcut}
                onClick={() => onTool(t.id)}
                className={`group relative z-10 flex size-9 items-center justify-center rounded-xl transition-colors duration-200 ${
                  active ? 'text-white' : 'text-muted hover:bg-black/[0.04] hover:text-ink'
                } ${focusRing}`}
              >
                <Icon size={18} strokeWidth={2} />
                <Tooltip label={t.label} shortcut={t.shortcut} />
              </button>
            )
          })}
        </div>

        <Divider />

        {/* Desktop: colour and width inline */}
        <div className="hidden items-center sm:flex">
          <ColorPicker color={color} onColor={onColor} />
          <Divider />
          <WidthPicker color={color} strokeWidth={strokeWidth} onWidth={onWidth} />
        </div>

        {/* Phone: one swatch button that opens the colour and width popover */}
        <button
          type="button"
          aria-label="Colour and width"
          aria-expanded={styleOpen}
          onClick={() => setStyleOpen((open) => !open)}
          className={`flex size-9 items-center justify-center rounded-xl sm:hidden ${focusRing}`}
        >
          <span className="size-5 rounded-full ring-2 ring-white" style={{ backgroundColor: color, boxShadow: `0 0 0 3.5px ${color}` }} />
        </button>

        {styleOpen && (
          <div className="absolute right-0 bottom-full mb-2 flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-lg shadow-black/5 sm:hidden">
            <ColorPicker color={color} onColor={onColor} />
            <WidthPicker color={color} strokeWidth={strokeWidth} onWidth={onWidth} />
          </div>
        )}
      </div>
    </div>
  )
}
