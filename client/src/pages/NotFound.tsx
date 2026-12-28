import { Link } from 'react-router'

/** Unknown URLs and malformed board links land here instead of a blank page. */
export function NotFound() {
  return (
    <main className="flex min-h-full flex-col items-center justify-center px-6 text-center">
      <p className="text-sm font-semibold tracking-wide text-accent uppercase">404</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Nothing drawn here</h1>
      <p className="mt-3 max-w-sm text-muted">This link doesn't lead to a board. It may have been mistyped or cut short.</p>
      <Link
        to="/"
        className="mt-8 rounded-xl bg-ink px-5 py-3 font-medium text-white transition hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Back to Inkroom
      </Link>
    </main>
  )
}
