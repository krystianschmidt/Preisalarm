"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import type { WorkerStatusView } from "@/lib/view/worker";

/**
 * Client component, because it follows the address. What it shows arrives as
 * plain props from the server-rendered shell — the type is imported (erased by
 * `verbatimModuleSyntax`), never a value, so nothing here reaches the database.
 */

interface NavEntry {
  label: string;
  href: string;
  /** Routes that should also mark this entry active. */
  alsoActiveFor?: string[];
}

const ENTRIES: NavEntry[] = [
  { label: "Dashboard", href: "/" },
  {
    label: "Produkte",
    href: "/produkte",
    // The detail screen keeps its parent highlighted.
    alsoActiveFor: ["/produkte/"],
  },
  { label: "Review", href: "/review" },
  { label: "Alarme", href: "/alarme" },
];

const SETTINGS: NavEntry = { label: "Einstellungen", href: "/einstellungen" };

function isActive(entry: NavEntry, pathname: string): boolean {
  if (entry.href === "/") return pathname === "/";
  if (pathname === entry.href) return true;
  return (entry.alsoActiveFor ?? []).some((prefix) =>
    pathname.startsWith(prefix),
  );
}

/**
 * Next keeps this frame while the page in it changes, and fetches only the
 * page. A tab left open overnight went on showing yesterday's run beside the
 * prices measured this morning.
 */
function useFreshFrame(pathname: string): void {
  const router = useRouter();
  const loadedWith = useRef(pathname);

  useEffect(() => {
    if (loadedWith.current === pathname) return;
    loadedWith.current = pathname;
    router.refresh();
  }, [pathname, router]);
}

function NavItem({
  entry,
  pathname,
  waiting = 0,
}: {
  entry: NavEntry;
  pathname: string;
  /** How many things behind this entry wait for the user. */
  waiting?: number;
}) {
  const active = isActive(entry, pathname);

  return (
    <Link
      href={entry.href}
      aria-current={active ? "page" : undefined}
      className={[
        "flex items-center justify-between rounded-[var(--radius-chip)] px-3 py-2 text-[13.5px] transition-colors duration-100",
        active
          ? "bg-accent-tint text-accent font-semibold"
          : "text-ink-soft hover:bg-line-softer",
      ].join(" ")}
    >
      {entry.label}
      {waiting > 0 ? (
        <span className="min-w-[19px] rounded-full bg-warn px-1.5 text-center text-[11px] leading-[19px] font-bold text-ink-strong">
          {waiting}
          <span className="sr-only"> offen</span>
        </span>
      ) : null}
    </Link>
  );
}

export function Sidebar({
  worker,
  openReviews,
}: {
  worker: WorkerStatusView;
  /** Null when it could not be read. Shown as no number, never as zero. */
  openReviews: number | null;
}) {
  const pathname = usePathname();
  useFreshFrame(pathname);

  return (
    <aside className="sticky top-0 flex h-dvh w-[var(--spacing-sidebar)] shrink-0 flex-col overflow-y-auto border-r border-line bg-sidebar">
      <div className="px-5 py-4">
        <span className="text-[15px] font-extrabold tracking-tight text-ink-strong">
          Preiswächter
        </span>
      </div>

      <nav className="flex-1 px-3 space-y-0.5">
        {ENTRIES.map((entry) => (
          <NavItem
            key={entry.href}
            entry={entry}
            pathname={pathname}
            waiting={entry.href === "/review" ? (openReviews ?? 0) : 0}
          />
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
