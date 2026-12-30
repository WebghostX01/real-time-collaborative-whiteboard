// Tidying short pieces of text people type: names and board titles.

/**
 * No control characters (they become spaces), no runs of spaces, no leading
 * or trailing space. Returns null if nothing usable is left or it's longer
 * than `max`, so the caller can refuse it.
 */
export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const text = v
    .replace(/\p{Cc}/gu, ' ') // newlines, tabs, escapes...
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > 0 && text.length <= max ? text : null
}
