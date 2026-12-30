import { useState } from 'react'
import { LIMITS } from '@shared/limits'

interface BoardTitleProps {
  title: string
  onRename: (title: string) => Promise<boolean>
}

/**
 * The board's name, top-left. Click to rename: Enter or clicking away saves
 * it for everyone, Esc cancels. Empty names are ignored.
 */
export function BoardTitle({ title, onRename }: BoardTitleProps) {
  const [draft, setDraft] = useState<string | null>(null)

  function finish() {
    if (draft === null) return
    const next = draft.trim()
    setDraft(null)
    if (next && next !== title) void onRename(next)
  }

  if (draft !== null) {
    return (
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setDraft(null)
        }}
        onFocus={(e) => e.target.select()}
        maxLength={LIMITS.maxTitleLength}
        autoFocus
        spellCheck={false}
        aria-label="Board name"
        className="w-56 rounded-lg border border-accent bg-surface px-2 py-1 text-sm font-medium text-ink outline-none ring-2 ring-accent/20"
      />
    )
  }

  return (
    <button
      type="button"
      onClick={() => setDraft(title)}
      title="Rename board"
      className="max-w-64 truncate rounded-lg border border-transparent px-2 py-1 text-sm font-medium text-ink transition-colors hover:border-line hover:bg-surface/80 focus-visible:outline-2 focus-visible:outline-accent"
    >
      {title}
    </button>
  )
}
