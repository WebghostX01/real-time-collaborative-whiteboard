import { CloudCheck, CloudOff, CloudUpload } from 'lucide-react'
import type { ConnectionStatus } from '../hooks/useBoardSync'
import type { SaveState } from '../lib/saveTracker'

/**
 * Whether your changes are safe, the way document editors show it. "Saved"
 * appears only once the database has confirmed every change you made, never
 * on a guess. Nothing shows until you've changed something.
 */
export function SaveStatus({ state, connection }: { state: SaveState; connection: ConnectionStatus }) {
  const offline = connection !== 'connected' && state !== 'idle'
  const label = offline ? 'Not saved: offline' : state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : null
  const Icon = offline ? CloudOff : state === 'saving' ? CloudUpload : CloudCheck

  return (
    <span role="status" aria-live="polite" className="flex items-center gap-1.5 text-xs font-medium text-muted">
      {label && (
        <>
          <Icon size={14} strokeWidth={2} aria-hidden className={state === 'saving' && !offline ? 'animate-pulse' : ''} />
          {label}
        </>
      )}
    </span>
  )
}
