"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import {
  confirmReviewAction,
  reopenReviewAction,
  rejectReviewAction,
  type ReviewActionResult,
} from "@app/review/actions";
import { useToast } from "@/components/ui/Toast";
import { settle } from "@/lib/ui/settle";
import type { OfferQuestion } from "@/lib/view/review";

/**
 * One answerable question.
 *
 * Receives a prepared view model and imports only the *type* from the view
 * module — a value import would drag the database into a client bundle.
 *
 * No confirmation dialog: an answer is reversible, and confirming reversible
 * actions trains people to dismiss dialogs. The undo lives in the toast and,
 * for longer than that, in the answered list.
 */
export function ReviewCard({ question }: { question: OfferQuestion }) {
  const showToast = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState("");
  const [learn, setLearn] = useState(false);

  function run(
    action: () => Promise<ReviewActionResult>,
    successMessage: string,
  ) {
    setError(null);
    startTransition(async () => {
      const result = await settle(action());
      if (!result.ok) {
        setError(result.message);
        return;
      }
      showToast({
        message: successMessage,
        undo: () => reopenReviewAction(question.id),
      });
    });
  }

  return (
    <article className="rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)]">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <Link
            href={`/produkte/${question.productId}`}
            className="text-[12px] font-semibold text-accent hover:underline"
          >
            {question.productTitle}
          </Link>
          <h3 className="mt-0.5 truncate text-[14px] font-bold text-ink-strong">
            {question.offerTitle}
          </h3>
          <p className="mt-0.5 text-[11.5px] text-ink-faint">
            {question.merchant} · gefragt {question.asked}
          </p>
        </div>

        <div className="shrink-0 text-right">
          {/*
            As published. No per-unit figure and no delta: the unit is often
            exactly what is being asked about, so a derived number here would
            be invented.
          */}
          <div className="tabular text-[16px] font-bold text-ink-strong">
            {question.price ?? "Kein Preis"}
          </div>
          <div className="text-[10.5px] text-ink-fainter">wie angegeben</div>
        </div>
      </header>

      <p className="mt-3 rounded-[var(--radius-chip)] bg-warn-tint px-3 py-2 text-[12.5px] text-warn-deep">
        {question.question}
      </p>

      <table className="mt-3 w-full text-left text-[12px]">
        <thead className="text-[10.5px] uppercase tracking-wide text-ink-fainter">
          <tr>
            <th scope="col" className="w-px whitespace-nowrap pr-4">
              Merkmal
            </th>
            <th scope="col" className="w-1/2 pr-4">
              Soll
            </th>
            <th scope="col">Ist</th>
          </tr>
        </thead>
        <tbody className="align-top">
          {question.comparison.map((row) => (
            <ComparisonLine key={row.label} row={row} />
          ))}
        </tbody>
      </table>

      {question.needsBundleCount ? (
        <label className="mt-3 flex items-center gap-2 text-[12.5px] text-ink-soft">
          Für wie viele Stück gilt dieser Preis?
          <input
            type="number"
            min={1}
            step={1}
            value={count}
            onChange={(event) => setCount(event.target.value)}
            className="tabular w-20 rounded-[var(--radius-chip)] border border-line px-2 py-1 text-[13px]"
          />
        </label>
      ) : null}

      {question.learnableToken !== null ? (
        <label className="mt-2 flex items-center gap-2 text-[12.5px] text-ink-soft">
          <input
            type="checkbox"
            checked={learn}
            onChange={(event) => setLearn(event.target.checked)}
          />
          Künftig automatisch annehmen, wenn „{question.learnableToken}“ im
          Titel steht
        </label>
      ) : null}

      {error !== null ? (
        <p
          role="alert"
          className="mt-3 text-[12.5px] font-semibold text-bad-strong"
        >
          {error}
        </p>
      ) : null}

      <footer className="mt-4 flex items-center gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(
              () =>
                confirmReviewAction(question.id, {
                  ...(count.trim() === "" ? {} : { bundleCount: count }),
                  learn,
                }),
              "Angebot angenommen.",
            )
          }
          className="rounded-[var(--radius-button)] bg-good px-3.5 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-50"
        >
          Passt – annehmen
        </button>

        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(() => rejectReviewAction(question.id), "Angebot verworfen.")
          }
          className="rounded-[var(--radius-button)] border border-line px-3.5 py-1.5 text-[12.5px] font-semibold text-ink-soft hover:bg-line-softer disabled:opacity-50"
        >
          Passt nicht
        </button>

        {/*
          Into the editor, like the specification question's own action. This
          offer can also be settled by sharpening the product rather than by
          judging it, and landing on a collapsed card would make that the
          longer road for no reason.
        */}
        <Link
          href={`/produkte/${question.productId}?bearbeiten=1`}
          className="text-[12.5px] font-semibold text-accent hover:underline"
        >
          Spezifikation anpassen
        </Link>

        {question.url !== null ? (
          <a
            href={question.url}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto text-[12.5px] text-ink-faint hover:underline"
          >
            Zum Angebot
          </a>
        ) : null}
      </footer>
    </article>
  );
}

function ComparisonLine({ row }: { row: OfferQuestion["comparison"][number] }) {
  return (
    <tr>
      <th
        scope="row"
        className="whitespace-nowrap pr-4 pt-1 font-normal text-ink-faint"
      >
        {row.label}
      </th>
      <td className="pr-4 pt-1 text-ink-soft">{row.wanted}</td>
      <td
        className={[
          "pt-1",
          row.state === "unclear"
            ? "font-semibold text-warn-deep"
            : "text-ink-soft",
        ].join(" ")}
      >
        {row.found}
      </td>
    </tr>
  );
}
