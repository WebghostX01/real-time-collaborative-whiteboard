interface TooltipProps {
  label: string
  shortcut?: string
  /** Which side of the button it appears on. */
  side?: 'top' | 'bottom'
}

/**
 * Hover/focus label with its keyboard shortcut. Put it inside a button that
 * has the `group` and `relative` classes. Desktop only: touch has no hover.
 * Hidden from screen readers, because the button's aria-label already says it.
 */
export function Tooltip({ label, shortcut, side = 'bottom' }: TooltipProps) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute left-1/2 hidden -translate-x-1/2 items-center gap-1.5 rounded-md bg-ink px-2 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100 group-hover:delay-300 group-focus-visible:opacity-100 sm:flex ${
        side === 'bottom' ? 'top-full mt-2.5' : 'bottom-full mb-2.5'
      }`}
    >
      {label}
      {shortcut && <kbd className="rounded bg-white/15 px-1 font-sans text-[10px] leading-4">{shortcut}</kbd>}
    </span>
  )
}

