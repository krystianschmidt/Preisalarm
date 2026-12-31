import Link from "next/link";

import { buttonClass } from "@/components/ui/button";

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
    <header className="sticky top-0 z-10 flex h-[var(--spacing-topbar)] items-center justify-between gap-3 border-b border-line bg-canvas/85 px-4 backdrop-blur md:px-7">
      <div className="min-w-0">
        <h1 className="truncate text-[17px] font-bold tracking-tight text-ink-strong">
          {title}
        </h1>
        {subtitle ? (
          <p className="truncate text-[12px] text-ink-faint">{subtitle}</p>
        ) : null}
      </div>

      <Link href="/produkte/neu" className={buttonClass("primary")}>
        <span aria-hidden>+</span>
        <span className="sr-only md:not-sr-only">Neues Produkt</span>
      </Link>
    </header>
  );
}

export function PageBody({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-[var(--spacing-content)] px-4 py-5 md:px-7 md:py-6">
      {children}
    </main>
  );
}
