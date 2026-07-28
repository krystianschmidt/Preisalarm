"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Client component purely for active-route highlighting. It receives no data
 * and imports nothing that reaches the database.
 */

interface NavEntry {
  label: string;
  href: string;
  /** Screens that do not exist yet are shown but not navigable. */
  available: boolean;
  /** Routes that should also mark this entry active. */
  alsoActiveFor?: string[];
}

const ENTRIES: NavEntry[] = [
  { label: "Dashboard", href: "/", available: true },
  {
    label: "Produkte",
    href: "/produkte",
    available: true,
    // The detail screen keeps its parent highlighted.
    alsoActiveFor: ["/produkte/"],
  },
  { label: "Review", href: "/review", available: false },
  { label: "Alarme", href: "/alarme", available: false },
];

const SETTINGS: NavEntry = {
  label: "Einstellungen",
  href: "/einstellungen",
  available: false,
};

function isActive(entry: NavEntry, pathname: string): boolean {
  if (entry.href === "/") return pathname === "/";
  if (pathname === entry.href) return true;
  return (entry.alsoActiveFor ?? []).some((prefix) =>
    pathname.startsWith(prefix),
  );
}

function NavItem({ entry, pathname }: { entry: NavEntry; pathname: string }) {
  const active = isActive(entry, pathname);

  if (!entry.available) {
    return (
      <span
        aria-disabled="true"
        title="Dieser Bereich ist noch nicht gebaut"
        className="flex items-center justify-between rounded-[var(--radius-chip)] px-3 py-2 text-[13.5px] text-ink-fainter/70 cursor-not-allowed select-none"
      >
        {entry.label}
        <span className="text-[10px] uppercase tracking-wide text-ink-fainter/70">
          bald
        </span>
      </span>
    );
  }

  return (
    <Link
      href={entry.href}
      aria-current={active ? "page" : undefined}
      className={[
        "block rounded-[var(--radius-chip)] px-3 py-2 text-[13.5px] transition-colors duration-100",
        active
          ? "bg-accent-tint text-accent font-semibold"
          : "text-ink-soft hover:bg-line-softer",
      ].join(" ")}
    >
      {entry.label}
    </Link>
  );
}

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-[var(--spacing-sidebar)] shrink-0 border-r border-line bg-sidebar flex flex-col">
      <div className="px-5 py-4">
        <span className="text-[15px] font-extrabold tracking-tight text-ink-strong">
          Preiswächter
        </span>
      </div>

      <nav className="flex-1 px-3 space-y-0.5">
        {ENTRIES.map((entry) => (
          <NavItem key={entry.href} entry={entry} pathname={pathname} />
        ))}
        <div className="my-2 border-t border-line" />
        <NavItem entry={SETTINGS} pathname={pathname} />
      </nav>

      <WorkerStatus />
    </aside>
  );
}

/**
 * There is no worker yet. The prototype shows "Zuletzt 14:32 · Nächste 18:00";
 * printing that here would be inventing a system state, so this says plainly
 * that nothing is running.
 */
function WorkerStatus() {
  return (
    <div className="m-3 rounded-[var(--radius-chip)] border border-line bg-card px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-ink-fainter" />
        <span className="text-[12px] font-semibold text-ink-soft">
          Suche inaktiv
        </span>
      </div>
      <p className="mt-1 text-[11px] leading-snug text-ink-fainter">
        Kein Worker läuft. Daten stammen aus dem Seed.
      </p>
    </div>
  );
}
