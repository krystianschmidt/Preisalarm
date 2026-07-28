/**
 * The top bar. Each screen renders its own, so the title comes from the screen
 * rather than from a lookup table that has to be kept in step with routing.
 */
export function PageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <header className="sticky top-0 z-10 flex h-[var(--spacing-topbar)] items-center justify-between border-b border-line bg-canvas/85 px-7 backdrop-blur">
      <div>
        <h1 className="text-[17px] font-bold tracking-tight text-ink-strong">
          {title}
        </h1>
        {subtitle ? (
          <p className="text-[12px] text-ink-faint">{subtitle}</p>
        ) : null}
      </div>

      {/*
        The definition chat does not exist yet. Rendering an enabled button that
        goes nowhere would be worse than saying so.
      */}
      <span
        aria-disabled="true"
        title="Der KI-Definitionsdialog ist noch nicht gebaut"
        className="cursor-not-allowed select-none rounded-[var(--radius-button)] border border-line-strong px-3.5 py-2 text-[13px] font-semibold text-ink-fainter"
      >
        Neues Produkt
      </span>
    </header>
  );
}

export function PageBody({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-[var(--spacing-content)] px-7 py-6">
      {children}
    </main>
  );
}
