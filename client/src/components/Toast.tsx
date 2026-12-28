import { useEffect } from 'react'

export interface ToastData {
  /** Changes for every new toast, so the timer restarts even if the message is the same. */
  id: number
  message: string
  action?: { label: string; onClick: () => void }
}

interface ToastProps {
  toast: ToastData | null
  onClose: () => void
}

/** How long a toast stays up (ms). */
const TOAST_MS = 5000

/**
 * A small notice with an optional action, like "Board cleared · Undo".
 * Announced politely to screen readers through aria-live.
 */
export function Toast({ toast, onClose }: ToastProps) {
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(onClose, TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast, onClose])

  return (
    <div
      role="status"
      aria-live="polite"
      // Above the phone toolbar at the bottom; bottom-centre on desktop.
      className="pointer-events-none fixed inset-x-0 bottom-20 z-20 flex justify-center px-4 sm:bottom-6"
    >
      {toast && (
        <div className="pointer-events-auto flex animate-[toast-in_200ms_ease-out] items-center gap-3 rounded-xl bg-ink py-2 pr-2 pl-4 text-sm text-white shadow-lg">
          {toast.message}
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action?.onClick()
                onClose()
              }}
              className="rounded-lg px-2.5 py-1 font-semibold text-accent-soft transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-accent-soft"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
