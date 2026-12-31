"use client";

import { useTransition } from "react";

import { setSearchIntervalAction } from "@app/produkte/actions";
import { useToast } from "@/components/ui/Toast";
import type { SearchInterval } from "@/lib/schedule";
import { INTERVAL_LABELS } from "@/lib/ui/search-interval";
import { settle } from "@/lib/ui/settle";

/** How often a product is searched. Takes effect at once and can be undone. */
export function SearchRhythm({
  productId,
  interval,
}: {
  productId: number;
  interval: SearchInterval;
}) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function change(next: SearchInterval): void {
    startTransition(async () => {
      const result = await settle(setSearchIntervalAction(productId, next));
      toast(
        result.ok
          ? {
              message: `Gesucht wird: ${INTERVAL_LABELS[next]}`,
              undo: () => setSearchIntervalAction(productId, interval),
            }
          : { message: result.message },
      );
    });
  }

  return (
    <label className="flex items-center gap-2 text-[12px] text-ink-faint">
      <span>Wie oft?</span>
      <select
        value={interval}
        disabled={pending}
        onChange={(event) => change(event.target.value as SearchInterval)}
        className="min-h-9 rounded-[var(--radius-chip)] border border-line bg-card px-2 text-[12.5px] text-ink-soft outline-none focus:border-accent-tint-border disabled:opacity-50"
      >
        {Object.entries(INTERVAL_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
