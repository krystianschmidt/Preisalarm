"use client";

import { useState, useTransition } from "react";

import { saveSearchTimesAction } from "@app/einstellungen/actions";
import { useToast } from "@/components/ui/Toast";
import { buttonClass } from "@/components/ui/button";
import { settle } from "@/lib/ui/settle";

/** Where the times start when somebody picks how many there should be. */
const SPREAD = [
  ["06:00"],
  ["06:00", "18:00"],
  ["06:00", "12:00", "18:00"],
  ["06:00", "11:00", "16:00", "21:00"],
];

/**
 * How often a day, and when.
 *
 * Give it a `key` made of the stored times, so that it starts afresh with what
 * was saved.
 */
export function SearchTimes({
  stored,
  monthly,
  allowance,
}: {
  /** Null while a schedule from the environment applies. */
  stored: string[] | null;
  /** Searches a month for one, two, three and four times a day. */
  monthly: number[];
  /** Searches the provider answers in a month, as far as known. */
  allowance: number | null;
}) {
  const [times, setTimes] = useState(stored ?? SPREAD[0]!);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const dirty = stored === null || times.join() !== stored.join();
  const needed = monthly[times.length - 1] ?? 0;
  const tooMany = allowance !== null && needed > allowance;

  function save(): void {
    setError(null);
    startTransition(async () => {
      const result = await settle(saveSearchTimesAction(times));
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast(
        stored === null
          ? { message: "Suchplan gespeichert" }
          : {
              message: "Suchplan gespeichert",
              undo: () => saveSearchTimesAction(stored),
            },
      );
    });
  }

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="text-[12px] text-ink-faint">Wie oft am Tag?</legend>
        <div className="mt-1.5 flex gap-1.5">
          {SPREAD.map((spread, index) => (
            <button
              key={index}
              type="button"
              aria-pressed={times.length === spread.length}
              onClick={() => {
                if (times.length !== spread.length) setTimes(spread);
              }}
              className={[
                "min-h-10 min-w-12 rounded-[var(--radius-chip)] border px-3 text-[13px] md:min-h-9",
                times.length === spread.length
                  ? "border-accent-tint-border bg-accent-tint font-semibold text-accent"
                  : "border-line bg-card text-ink-soft hover:bg-line-softer",
              ].join(" ")}
            >
              {spread.length}×
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-[12px] text-ink-faint">Um wie viel Uhr?</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {times.map((time, index) => (
            <input
              key={index}
              type="time"
              required
              value={time}
              aria-label={`${index + 1}. Uhrzeit`}
              onChange={(event) =>
                setTimes(
                  times.map((old, at) =>
                    at === index ? event.target.value : old,
                  ),
                )
              }
              className="tabular min-h-10 rounded-[var(--radius-chip)] border border-line bg-card px-2.5 text-[13px] outline-none focus:border-accent-tint-border md:min-h-9"
            />
          ))}
        </div>
      </fieldset>

      <p
        className={`text-[12.5px] leading-snug ${tooMany ? "text-warn-deep" : "text-ink-faint"}`}
      >
        Mit deinen Produkten sind das rund {needed} Suchen im Monat
        {allowance === null ? "." : `, ${allowance} sind enthalten.`}
        {tooMany
          ? " Das reicht nicht. Suche seltener, oder stelle einzelne Produkte auf einen größeren Abstand."
          : ""}
      </p>

      {error !== null ? (
        <p
          role="alert"
          className="rounded-[var(--radius-chip)] bg-bad-tint px-2.5 py-1.5 text-[12.5px] text-bad-strong"
        >
          {error}
        </p>
      ) : null}

      <button
        type="button"
        onClick={save}
        disabled={pending || !dirty}
        className={buttonClass("primary")}
      >
        Speichern
      </button>
    </div>
  );
}
