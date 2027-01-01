"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import type { WorkerStatusView } from "@/lib/view/worker";

/**
 * The way around: a column beside the page, and on a phone a bar below it.
 *
 * Client component, because it follows the address. What it shows arrives as
 * plain props from the server-rendered shell — the type is imported (erased by
 * `verbatimModuleSyntax`), never a value, so nothing here reaches the database.
 */

interface NavEntry {
  label: string;
  href: string;
  /** One path in a box of 24 by 24. */
  icon: string;
  /** Routes that should also mark this entry active. */
  alsoActiveFor?: string[];
}

const ENTRIES: NavEntry[] = [
  {
    label: "Übersicht",
    href: "/",
    icon: "M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z",
  },
  {
    label: "Produkte",
    href: "/produkte",
    icon: "M4 6h16M4 12h16M4 18h10",
    // The detail screen keeps its parent highlighted.
    alsoActiveFor: ["/produkte/"],
  },
  {
    label: "Fragen",
    href: "/review",
    icon: "M9 9.5a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 1.8v.5M12 18v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18",
  },
  {
    label: "Alarme",
    href: "/alarme",
    icon: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 21h4",
  },
  {
    label: "Einstellungen",
    href: "/einstellungen",
    icon: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4",
    alsoActiveFor: ["/laeufe"],
  },
];

function isActive(entry: NavEntry, pathname: string): boolean {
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
  waiting,
}: {
  entry: NavEntry;
  pathname: string;
  /** How many things behind this entry wait for the user. */
  waiting: number;
}) {
  const active = isActive(entry, pathname);

  return (
    <Link
      href={entry.href}
      aria-current={active ? "page" : undefined}
      className={[
        "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[10.5px] transition-colors duration-100",
        "md:flex-none md:flex-row md:justify-start md:gap-2.5 md:rounded-[var(--radius-chip)] md:px-3 md:py-2 md:text-[13.5px]",
        active
          ? "font-semibold text-accent md:bg-accent-tint"
          : "text-ink-soft md:hover:bg-line-softer",
      ].join(" ")}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="h-[22px] w-[22px] shrink-0 md:h-[17px] md:w-[17px]"
      >
        <path
          d={entry.icon}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="max-w-full truncate">{entry.label}</span>
      {waiting > 0 ? (
        <span className="absolute top-1.5 left-1/2 ml-1.5 min-w-[17px] rounded-full bg-warn px-1 text-center text-[10.5px] leading-[17px] font-bold text-ink-strong md:static md:ml-auto md:min-w-[19px] md:px-1.5 md:text-[11px] md:leading-[19px]">
          {waiting}
          <span className="sr-only"> offen</span>
        </span>
      ) : null}
    </Link>
  );
}

export function Navigation({
  worker,
  openReviews,
  version,
}: {
  worker: WorkerStatusView;
  /** Null when it could not be read. Shown as no number, never as zero. */
  openReviews: number | null;
  version: string;
}) {
  const pathname = usePathname();
  useFreshFrame(pathname);

  return (
    <aside className="contents border-line bg-sidebar md:sticky md:top-0 md:flex md:h-dvh md:w-[var(--spacing-sidebar)] md:shrink-0 md:flex-col md:overflow-y-auto md:border-r">
      <div className="hidden px-5 py-4 md:block">
        <span className="text-[15px] font-extrabold tracking-tight text-ink-strong">
          Preiswächter
        </span>
      </div>

      <nav
        aria-label="Bereiche"
        className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(var(--spacing-tabbar)+env(safe-area-inset-bottom))] border-t border-line bg-sidebar pb-[env(safe-area-inset-bottom)] md:static md:h-auto md:flex-1 md:flex-col md:gap-0.5 md:border-0 md:px-3 md:pb-0"
      >
        {ENTRIES.map((entry) => (
          <NavItem
            key={entry.href}
            entry={entry}
            pathname={pathname}
            waiting={entry.href === "/review" ? (openReviews ?? 0) : 0}
          />
        ))}
      </nav>

      <WorkerStatus status={worker} />

      {/* A phone has no room for it here; the settings show it as well. */}
      <p className="hidden px-6 pb-4 text-[11px] leading-snug text-ink-fainter md:block">
        {version}
      </p>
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
 * What the worker says about itself: a box in the column, one line on a phone.
 *
 * Leads to the recorded runs, but only when there are any. Linking to an empty
 * screen would be an offer with nothing behind it.
 */
function WorkerStatus({ status }: { status: WorkerStatusView }) {
  const body = (
    <>
      <div className="flex items-center gap-2">
        <span
          className={[
            "h-1.5 w-1.5 shrink-0 rounded-full",
            DOT_TONE[status.tone],
            status.kind === "busy" ? "animate-pulse" : "",
          ].join(" ")}
        />
        <span className="text-[12px] font-semibold whitespace-nowrap text-ink-soft md:whitespace-normal">
          {status.label}
        </span>
      </div>
      {status.detail !== null ? (
        <p className="truncate text-[11px] leading-snug text-ink-fainter md:mt-1 md:overflow-visible md:whitespace-normal">
          {status.detail}
        </p>
      ) : null}
    </>
  );

  const box =
    "order-first flex min-w-0 items-center gap-3 border-b border-line bg-card px-4 py-2 md:order-none md:m-3 md:block md:rounded-[var(--radius-chip)] md:border md:px-3 md:py-2.5";

  if (!status.hasRuns) return <div className={box}>{body}</div>;

  return (
    <Link href="/laeufe" className={`${box} hover:bg-line-softer`}>
      {body}
    </Link>
  );
}
