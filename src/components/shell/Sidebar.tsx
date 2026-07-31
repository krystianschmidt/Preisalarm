"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import type { WorkerStatusView } from "@/lib/view/worker";

/**
 * Client component for active-route highlighting. The worker status arrives as
 * a plain prop from the server-rendered shell — the type is imported (erased by
 * `verbatimModuleSyntax`), never a value, so nothing here reaches the database.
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
  { label: "Review", href: "/review", available: true },
  { label: "Alarme", href: "/alarme", available: true },
];

const SETTINGS: NavEntry = {
  label: "Einstellungen",
  href: "/einstellungen",
  available: true,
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

export function Sidebar({ worker }: { worker: WorkerStatusView }) {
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

      <WorkerStatus status={worker} />
    </aside>
  );
}

const DOT_TONE: Record<WorkerStatusView["tone"], string> = {
  neutral: "bg-ink-fainter",
  good: "bg-good",
  warn: "bg-warn",
  bad: "bg-bad",
};

/**
 * What the last recorded run says, and nothing else.
 *
 * No next-run time: the prototype shows „Zuletzt 14:32 · Nächste 18:00", and
 * the second half is a claim that a worker is alive — which nothing here
 * establishes. The fixed „Kein Worker läuft" this replaces was the same
 * invention pointing the other way, and it was displayed while the worker was
 * running.
 *
 * It reports one run out of however many exist: enough to notice a problem,
 * not enough to understand one. So it leads to the records — but only when
 * there are any. Linking from „noch kein Lauf" to an empty screen would be an
 * offer with nothing behind it.
 */
function WorkerStatus({ status }: { status: WorkerStatusView }) {
  const body = (
    <>
      <div className="flex items-center gap-2">
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_TONE[status.tone]}`}
        />
        <span className="text-[12px] font-semibold text-ink-soft">
          {status.label}
        </span>
      </div>
      {status.detail !== null ? (
        <p className="mt-1 text-[11px] leading-snug text-ink-fainter">
          {status.detail}
        </p>
      ) : null}
    </>
  );

  const box =
    "m-3 rounded-[var(--radius-chip)] border border-line bg-card px-3 py-2.5";

  // „none" and „unknown" have no records behind them; everything else does.
  if (status.kind === "none" || status.kind === "unknown") {
    return <div className={box}>{body}</div>;
  }

  return (
    <Link href="/laeufe" className={`${box} block hover:bg-line-softer`}>
      {body}
    </Link>
  );
}
