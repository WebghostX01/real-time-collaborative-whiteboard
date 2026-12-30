import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { LIMITS } from '@shared/limits'
import { cleanName, initials, type PresenceUser } from '@shared/presence'
import type { ConnectionStatus as Status } from '../hooks/useBoardSync'
import { avatarLayout, nameList } from '../lib/avatars'
import { ConnectionStatus } from './ConnectionStatus'
import { Tooltip } from './Tooltip'

interface AvatarRowProps {
  users: PresenceUser[]
  self: PresenceUser
  status: Status
  onRename: (name: string) => boolean
  /** Shown to the right of the avatars (the Share button). */
  children?: ReactNode
}

const AVATAR =
  'relative flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white ring-2 ring-surface select-none'

/**
 * Who's here, top-right: overlapping avatars in each person's colour, you
 * first, "+N" when the row is full. Click your own avatar to rename yourself.
 * While the connection is down, only you are shown: the list would be stale.
 */
export function AvatarRow({ users, self, status, onRename, children }: AvatarRowProps) {
  const [renaming, setRenaming] = useState(false)
  const { shown, hidden } = avatarLayout(status === 'connected' ? users : [], self)
  const count = shown.length + hidden.length

  return (
    <div className="fixed top-4 right-4 z-10 flex items-center gap-2">
      <ConnectionStatus status={status} />
      <div
        role="group"
        aria-label={`${count} ${count === 1 ? 'person' : 'people'} on this board`}
        className="relative flex items-center rounded-full border border-line bg-surface/90 p-1 shadow-sm backdrop-blur-md"
      >
        {shown.map((user, i) => {
          const isSelf = user.id === self.id
          const style = { backgroundColor: user.color, zIndex: shown.length - i }
          const offset = i === 0 ? '' : '-ml-2'
          return isSelf ? (
            <button
              key={user.id}
              type="button"
              onClick={() => setRenaming((r) => !r)}
              aria-label={`You: ${user.name}. Rename`}
              aria-expanded={renaming}
              style={style}
              className={`group ${AVATAR} ${offset} cursor-pointer transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
            >
              {initials(user.name)}
              <Tooltip label={`${user.name} (you) · click to rename`} align="end" />
            </button>
          ) : (
            <span
              key={user.id}
              tabIndex={0}
              aria-label={user.name}
              style={style}
              className={`group ${AVATAR} ${offset} animate-[pop-in_200ms_ease-out] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
            >
              {initials(user.name)}
              <Tooltip label={user.name} align="end" />
            </span>
          )
        })}
        {hidden.length > 0 && (
          <span
            tabIndex={0}
            aria-label={nameList(hidden, Infinity)}
            className={`group ${AVATAR} -ml-2 bg-ink/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
          >
            +{hidden.length}
            <Tooltip label={nameList(hidden)} align="end" />
          </span>
        )}
        {renaming && <RenamePopover name={self.name} onRename={onRename} onClose={() => setRenaming(false)} />}
      </div>
      {children}
    </div>
  )
}

interface RenamePopoverProps {
  name: string
  onRename: (name: string) => boolean
  onClose: () => void
}

/** A small card under the avatars: type a name, Enter saves, Esc cancels. */
function RenamePopover({ name, onRename, onClose }: RenamePopoverProps) {
  const [value, setValue] = useState(name)
  const ref = useRef<HTMLFormElement>(null)
  const valid = cleanName(value) !== null

  // Clicking anywhere outside the card closes it without saving.
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [onClose])

  function submit(e: FormEvent) {
    e.preventDefault()
    if (onRename(value)) onClose()
  }

  return (
    <form
      ref={ref}
      onSubmit={submit}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="absolute top-full right-0 mt-2 w-64 animate-[toast-in_150ms_ease-out] rounded-xl border border-line bg-surface p-3 shadow-lg"
    >
      <label htmlFor="display-name" className="text-xs font-medium text-muted">
        Your name
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id="display-name"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onFocus={(e) => e.target.select()}
          maxLength={LIMITS.maxNameLength}
          autoFocus
          autoComplete="nickname"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-sm text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
        />
        <button
          type="submit"
          disabled={!valid}
          className="rounded-lg bg-accent px-3 text-sm font-medium text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40"
        >
          Save
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">Shown to everyone on this board.</p>
    </form>
  )
}
