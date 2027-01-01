"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState } from "react";

import {
  listHref,
  SORT_OPTIONS,
  STATUS_OPTIONS,
  TYPE_OPTIONS,
  type ProductFilters,
} from "@/lib/ui/product-filters";

const TYPING_PAUSE_MS = 250;

function Chip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={[
        "rounded-[var(--radius-chip)] border px-2.5 py-1.5 text-[12.5px] transition-colors",
        active
          ? "border-accent-tint-border bg-accent-tint font-semibold text-accent"
          : "border-line bg-card text-ink-soft hover:bg-line-softer",
      ].join(" ")}
    >
      {label}
    </button>
  );
}

/**
 * Offers the choice; the page applies it.
 *
 * The address is what counts, but it lags behind: a navigation takes a moment,
 * and in that moment somebody types on or picks a second filter. So the bar
 * keeps its own copy and always sends all of it. It follows the address only
 * when that moved without the bar's doing — „Zurück“, „Filter zurücksetzen“.
 */
export function FilterBar({ filters }: { filters: ProductFilters }) {
  const router = useRouter();
  const [chosen, setChosen] = useState(filters);

  const address = listHref(filters);
  const [seen, setSeen] = useState(address);
  const [sent, setSent] = useState(address);

  if (address !== seen) {
    setSeen(address);
    if (address !== sent) {
      setChosen(filters);
      setSent(address);
    }
  }

  function pick(part: Partial<ProductFilters>): void {
    const next = { ...chosen, ...part };
    setChosen(next);
    setSent(listHref(next));
    router.push(listHref(next));
  }

  // Replaces instead of adding to the history: „Zurück“ should leave the
  // search, not undo it letter by letter.
  const applyTyped = useEffectEvent(() => {
    setSent(listHref(chosen));
    router.replace(listHref(chosen));
  });
  const typedAhead = listHref(chosen) !== sent;

  useEffect(() => {
    if (!typedAhead) return;
    const pause = setTimeout(applyTyped, TYPING_PAUSE_MS);
    return () => clearTimeout(pause);
  }, [typedAhead, chosen.q]);

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div className="flex w-full gap-2">
        <input
          type="search"
          aria-label="Produkt suchen"
          value={chosen.q}
          onChange={(event) => setChosen({ ...chosen, q: event.target.value })}
          placeholder="Produkt suchen…"
          className="min-w-0 flex-1 rounded-[var(--radius-chip)] border border-line bg-card px-3 py-1.5 text-[13px] outline-none focus:border-accent-tint-border md:max-w-64"
        />
        <select
          value={chosen.sort}
          onChange={(event) =>
            pick({ sort: event.target.value as ProductFilters["sort"] })
          }
          aria-label="Sortierung"
          className="ml-auto min-w-0 rounded-[var(--radius-chip)] border border-line bg-card px-2 py-1.5 text-[12.5px] text-ink-soft outline-none"
        >
          {SORT_OPTIONS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div role="group" aria-label="Status" className="flex flex-wrap gap-1.5">
        {STATUS_OPTIONS.map(({ value, label }) => (
          <Chip
            key={value}
            label={label}
            active={chosen.status === value}
            onClick={() => pick({ status: value })}
          />
        ))}
      </div>

      <div role="group" aria-label="Gesucht wird" className="flex gap-1.5">
        {TYPE_OPTIONS.map(({ value, label }) => (
          <Chip
            key={value}
            label={label}
            active={chosen.type === value}
            onClick={() => pick({ type: value })}
          />
        ))}
      </div>
    </div>
  );
}
