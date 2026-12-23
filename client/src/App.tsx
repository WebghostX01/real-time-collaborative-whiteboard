// Placeholder screen to confirm React + Tailwind are wired up.
// The real Canvas and Toolbar replace this in milestone 1.
export default function App() {
  return (
    <main
      className="flex h-full items-center justify-center"
      style={{
        backgroundImage: 'radial-gradient(var(--color-line) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }}
    >
      <div className="rounded-2xl border border-line bg-surface px-8 py-6 text-center shadow-sm">
        <h1 className="text-xl font-semibold tracking-tight">Whiteboard</h1>
        <p className="mt-1 text-sm text-muted">Vite + React + TypeScript + Tailwind are ready.</p>
        <span className="mt-4 inline-block h-1.5 w-12 rounded-full bg-accent" />
      </div>
    </main>
  )
}
