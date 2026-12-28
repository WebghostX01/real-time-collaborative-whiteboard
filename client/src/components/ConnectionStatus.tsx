import type { ConnectionStatus as Status } from '../hooks/useBoardSync'

/**
 * A small pill that only appears when something's wrong with the connection.
 * When everything works, it stays out of the way.
 */
export function ConnectionStatus({ status }: { status: Status }) {
  const label = status === 'connecting' ? 'Connecting…' : status === 'offline' ? 'Offline' : null

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed top-4 right-4 z-10">
      {label && (
        <span className="flex animate-[toast-in_200ms_ease-out] items-center gap-2 rounded-full border border-line bg-surface/90 px-3 py-1.5 text-xs font-medium text-muted shadow-sm backdrop-blur-md">
          <span className={`size-2 rounded-full ${status === 'offline' ? 'bg-red-500' : 'animate-pulse bg-amber-400'}`} />
          {label}
        </span>
      )}
    </div>
  )
}
