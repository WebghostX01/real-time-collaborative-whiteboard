import { useEffect, useRef } from 'react'
import { TEXT_LINE_HEIGHT } from '../lib/tools'

interface TextEditorProps {
  x: number
  y: number
  color: string
  fontSize: number
  /** Called once when editing ends, with whatever was typed (maybe empty). */
  onDone: (text: string) => void
}

/**
 * A typing box laid over the canvas exactly where the text will appear.
 * SVG can't do text editing, so we let HTML do it and turn the result into
 * a text shape when you're done.
 *
 * Enter adds a line. Escape, or clicking anywhere else, finishes.
 */
export function TextEditor({ x, y, color, fontSize, onDone }: TextEditorProps) {
  const ref = useRef<HTMLDivElement>(null)
  // Escape triggers blur, and unmounting can too: make sure we finish only once.
  const finished = useRef(false)

  useEffect(() => {
    ref.current?.focus()
  }, [])

  function finish() {
    if (finished.current) return
    finished.current = true
    onDone(ref.current?.innerText ?? '')
  }

  return (
    <div
      ref={ref}
      // "plaintext-only": an editable box that grows with its content and
      // drops formatting from pasted text, so we always get plain text.
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label="Text"
      aria-multiline="true"
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          ref.current?.blur()
        }
      }}
      className="absolute min-w-[1ch] cursor-text font-sans font-semibold whitespace-pre caret-accent outline-none"
      style={{ left: x, top: y, color, fontSize, lineHeight: TEXT_LINE_HEIGHT }}
    />
  )
}
