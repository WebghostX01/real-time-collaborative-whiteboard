import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Share2, Smartphone } from 'lucide-react'
import { qrPath } from '../lib/qr'
import { Tooltip } from './Tooltip'

interface ShareMenuProps {
  title: string
}

/**
 * Share, top-right: copy the link, hand it to the phone's share sheet, or
 * let someone scan it off your screen.
 */
export function ShareMenu({ title }: ShareMenuProps) {
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)

  // Clicking anywhere outside, or Esc, closes it.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={wrapper} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="group relative flex h-10 items-center gap-1.5 rounded-full bg-accent px-3.5 text-sm font-medium text-white shadow-sm shadow-accent/30 transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Share2 size={15} strokeWidth={2.25} />
        <span className="hidden sm:inline">Share</span>
        <span className="sr-only sm:hidden">Share</span>
        {!open && <Tooltip label="Invite people to this board" align="end" />}
      </button>
      {open && <SharePanel title={title} />}
    </div>
  )
}

function SharePanel({ title }: { title: string }) {
  const url = window.location.href
  const [copied, setCopied] = useState(false)
  const qr = useMemo(() => qrPath(url), [url])
  const canShare = typeof navigator.share === 'function'
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(t)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      // Clipboard blocked (e.g. plain http on a phone): select the link so it can be copied by hand.
      input.current?.select()
    }
  }

  async function shareNative() {
    try {
      await navigator.share({ title: `${title} · Inkroom`, text: 'Draw with me on Inkroom', url })
    } catch {
      // cancelled: nothing to do
    }
  }

  return (
    <div
      role="dialog"
      aria-label="Share this board"
      className="absolute top-full right-0 mt-2 w-72 animate-[toast-in_150ms_ease-out] rounded-2xl border border-line bg-surface p-4 shadow-xl"
    >
      <p className="text-sm font-semibold text-ink">Invite people</p>
      <p className="mt-0.5 text-xs text-muted">Anyone with the link can view and draw.</p>

      <div className="mt-3 flex gap-2">
        <input
          ref={input}
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
          aria-label="Board link"
          className="min-w-0 flex-1 truncate rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
        />
        <button
          type="button"
          onClick={copy}
          className={`flex w-24 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${copied ? 'bg-emerald-600' : 'bg-accent hover:opacity-90'}`}
        >
          {copied ? <Check size={15} strokeWidth={2.5} /> : <Copy size={14} />}
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Link copied' : ''}
      </span>

      {canShare && (
        <button
          type="button"
          onClick={shareNative}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-line py-1.5 text-sm font-medium text-ink transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Smartphone size={15} />
          Share via…
        </button>
      )}

      <div className="mt-4 flex items-center gap-3 rounded-xl bg-canvas p-3">
        <svg
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          role="img"
          aria-label="QR code for this board's link"
          shapeRendering="crispEdges"
          className="size-24 shrink-0 rounded-lg bg-white"
        >
          <path d={qr.d} fill="#18181b" />
        </svg>
        <p className="text-xs text-muted">
          <span className="font-medium text-ink">Scan to join.</span> Point a phone camera at the code to open this board.
        </p>
      </div>
    </div>
  )
}
