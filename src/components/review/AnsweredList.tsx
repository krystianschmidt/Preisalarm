"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { reopenReviewAction } from "@app/review/actions";
import { settle } from "@/lib/ui/settle";
import type { AnsweredQuestion } from "@/lib/view/review";

/**
 * Decisions already made, with a way to take each one back.
 *
 * This exists because a rejected offer is otherwise unreachable: it has no
 * price point, and the product's offer table is built from price points, so
 * nothing else on any screen would ever mention it again. An undo that lived
 * only in the toast would give a permanent decision a five-second correction
 * window.
 */
export function AnsweredList({ items }: { items: AnsweredQuestion[] }) {
  const [open, setOpen] = useState(false);

  if (items.length === 0) return null;

  return (
    <section className="mt-8">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="text-[13px] font-semibold text-ink-soft hover:text-ink-strong"
      >
        <span aria-hidden="true">{open ? "▾" : "▸"}</span> Bereits beantwortet (
        {items.length})
      </button>

      {open ? (
        <ul className="mt-3 divide-y divide-line-soft rounded-[var(--radius-card)] border border-line bg-card">
          {items.map((item) => (
            <AnsweredRow key={item.id} item={item} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function AnsweredRow({ item }: { item: AnsweredQuestion }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <li className="flex items-center gap-4 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] text-ink-strong">
          {item.offerTitle}
        </div>
        <Link
          href={`/produkte/${item.productId}`}
          className="text-[11.5px] text-ink-faint hover:underline"
        >
          {item.productTitle}
        </Link>
        {error !== null ? (
          <p
            role="alert"
            className="text-[11.5px] font-semibold text-bad-strong"
          >
            {error}
          </p>
        ) : null}
      </div>

      <span
        className={[
          "shrink-0 rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold",
          item.decision === "confirmed"
            ? "bg-good-tint text-good-strong"
            : "bg-line-softer text-ink-soft",
        ].join(" ")}
      >
        {item.decisionLabel}
      </span>

      <span className="shrink-0 text-[11.5px] text-ink-fainter">
        {item.decidedAt}
      </span>

      {/* Nothing here undoes an edit to the product; the editor does. */}
      {item.decision === "spec-amended" ? (
        <Link
          href={`/produkte/${item.productId}?bearbeiten=1`}
          className="shrink-0 text-[12px] font-semibold text-accent hover:underline"
        >
          Bearbeiten
        </Link>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setError(null);
            startTransition(async () => {
              const result = await settle(reopenReviewAction(item.id));
              if (!result.ok) setError(result.message);
            });
          }}
          className="shrink-0 text-[12px] font-semibold text-accent hover:underline disabled:opacity-50"
        >
          Rückgängig
        </button>
      )}
    </li>
  );
}
