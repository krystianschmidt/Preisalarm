import Link from "next/link";

import type { DeltaView, PriceView } from "@/lib/price/format";
import { SPARKLINE_BOX } from "@/lib/ui/sparkline";
import {
  STATUS_BADGES,
  TYPE_BADGES,
  type ProductStatusToken,
} from "@/lib/ui/status";

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-card)] ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-2.5 text-[14px] font-bold tracking-tight text-ink-strong">
      {children}
    </h2>
  );
}

export function StatusBadge({ token }: { token: ProductStatusToken }) {
  const badge = STATUS_BADGES[token];
  return (
    <span
      className={`inline-block shrink-0 whitespace-nowrap rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
    >
      {badge.label}
    </span>
  );
}

/** How often a product is searched, beside its state. */
export function Rhythm({
  label,
  className = "",
}: {
  label: string | null;
  className?: string;
}) {
  return label === null ? null : (
    <span
      className={`whitespace-nowrap text-[11.5px] text-ink-faint ${className}`}
    >
      {label}
    </span>
  );
}

export function TypeBadge({ type }: { type: "concrete" | "category" }) {
  const badge = TYPE_BADGES[type];
  return (
    <span
      className={`inline-block shrink-0 whitespace-nowrap rounded-[var(--radius-pill)] px-1.5 py-0.5 text-[10.5px] font-semibold ${badge.className}`}
    >
      {badge.label}
    </span>
  );
}

/**
 * Renders a price together with its unit. The unit is part of the value, not
 * a separate optional prop — a set price and a per-item price differ by a
 * factor of four for tyres, and the number alone cannot tell them apart.
 */
export function Price({
  view,
  size = "base",
  tone = "neutral",
  fallback = "Noch kein Preis",
}: {
  view: PriceView | null;
  size?: "base" | "lg";
  tone?: "neutral" | "good";
  fallback?: string;
}) {
  if (view === null) {
    return <span className="text-[13px] text-ink-fainter">{fallback}</span>;
  }

  return (
    <span className="inline-flex flex-col items-end leading-tight">
      <span
        className={[
          "tabular font-semibold",
          size === "lg" ? "text-[21px]" : "text-[13.5px]",
          tone === "good" ? "text-good-strong" : "text-ink-strong",
        ].join(" ")}
      >
        {view.formatted}
      </span>
      {view.unitLabel ? (
        <span className="text-[10.5px] text-ink-fainter">{view.unitLabel}</span>
      ) : null}
    </span>
  );
}

/**
 * The same pair on one line, muted — for table cells and running text. In a
 * narrow cell the unit moves below the amount instead of into the next column.
 *
 * `Price` renders a right-aligned, stacked, bold block. It suits a
 * current-price column and a detail header and nothing else, so every call
 * site that wanted a different shape reached for `view.formatted` instead —
 * which is precisely the unwrapping the paired value exists to prevent. Four
 * of them did, and three were defects: a price target rendered as a bare
 * number beside a labelled current price, where reading it on the wrong basis
 * is a factor of four for a set of tyres.
 *
 * The escape hatch was taken because the correct path did not exist. This is
 * that path.
 *
 * **No way to suppress the label.** For a single-item product `unitLabel` is
 * already null and nothing extra renders, so an opt-out could serve only to
 * reintroduce the defect at the next call site where the label looked like
 * clutter.
 */
export function PriceInline({
  view,
  fallback = "—",
}: {
  view: PriceView | null;
  /** What an absent price reads as. A table cell wants a dash, prose does not. */
  fallback?: string;
}) {
  if (view === null) {
    return <span className="text-ink-fainter">{fallback}</span>;
  }

  return (
    <span>
      <span className="tabular whitespace-nowrap">{view.formatted}</span>
      {view.unitLabel ? (
        <>
          {" "}
          <span className="text-[11px] whitespace-nowrap text-ink-fainter">
            {view.unitLabel}
          </span>
        </>
      ) : null}
    </span>
  );
}

export function Delta({ view }: { view: DeltaView | null }) {
  if (view === null) {
    return <span className="text-[12px] text-ink-fainter">—</span>;
  }

  const tone = view.targetReached
    ? "text-good-strong"
    : view.direction === "up"
      ? "text-price-up"
      : "text-ink-muted";

  return (
    <span className={`tabular text-[12.5px] font-semibold ${tone}`}>
      {view.formatted}
    </span>
  );
}

/** `className` sets the size; the path keeps to its own box. */
export function Sparkline({
  path,
  trend,
  className = "h-6 w-[74px]",
}: {
  path: string | null;
  trend: "up" | "down" | null;
  className?: string;
}) {
  if (path === null) return null;

  const stroke = trend === "up" ? "var(--color-price-up)" : "var(--color-good)";

  return (
    <svg
      viewBox={`0 0 ${SPARKLINE_BOX.width} ${SPARKLINE_BOX.height}`}
      role="img"
      aria-label="Preisverlauf"
      className={`shrink-0 overflow-visible ${className}`}
    >
      <path d={path} fill="none" stroke={stroke} strokeWidth={1.6} />
    </svg>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: { label: string; href: string } | undefined;
}) {
  return (
    <Card className="px-8 py-14 text-center">
      <h3 className="text-[16px] font-bold text-ink-strong">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-[13.5px] leading-relaxed text-ink-faint">
        {body}
      </p>
      {action ? (
        <Link
          href={action.href}
          className="mt-5 inline-block rounded-[var(--radius-button)] bg-accent px-4 py-2 text-[13px] font-semibold text-white shadow-[var(--shadow-accent)] hover:bg-accent-hover"
        >
          {action.label}
        </Link>
      ) : null}
    </Card>
  );
}

export function InlineError({ message }: { message: string }) {
  return (
    <div className="mb-4 rounded-[var(--radius-card)] border border-bad-border bg-bad-tint px-4 py-3">
      <p className="text-[13px] font-semibold text-bad-strong">
        Daten konnten nicht geladen werden
      </p>
      <p className="mt-0.5 text-[12.5px] text-bad-strong/80">{message}</p>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-[var(--radius-card)] bg-line-soft ${className}`}
    />
  );
}
