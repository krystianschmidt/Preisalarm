"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Filter state lives in the URL, applied server-side. That keeps the table a
 * server component, makes a filtered view linkable, and avoids duplicating the
 * filter logic on both sides.
 */

const STATUS_OPTIONS = [
  { value: "alle", label: "Alle" },
  { value: "aktiv", label: "Aktiv" },
  { value: "pausiert", label: "Pausiert" },
  { value: "ziel", label: "Ziel erreicht" },
  { value: "review", label: "Review" },
] as const;

const TYPE_OPTIONS = [
  { value: "alle", label: "Alle Typen" },
  { value: "concrete", label: "Konkret" },
  { value: "category", label: "Kategorie" },
] as const;

const SORT_OPTIONS = [
  { value: "name", label: "Name" },
  { value: "delta", label: "Abstand zum Ziel" },
  { value: "aktiv", label: "Zuletzt geprüft" },
] as const;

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

export function FilterBar() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const status = params.get("status") ?? "alle";
  const type = params.get("type") ?? "alle";
  const sort = params.get("sort") ?? "name";
  const [search, setSearch] = useState(params.get("q") ?? "");

  // Applying one criterion must not drop the others.
  function update(key: string, value: string): void {
    const next = new URLSearchParams(params.toString());
    if (value === "" || value === "alle") next.delete(key);
    else next.set(key, value);

    const query = next.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  useEffect(() => {
    const handle = setTimeout(() => {
      if ((params.get("q") ?? "") !== search) update("q", search);
    }, 250);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Produkt suchen…"
        className="w-56 rounded-[var(--radius-chip)] border border-line bg-card px-3 py-1.5 text-[13px] outline-none focus:border-accent-tint-border"
      />

      <div className="flex gap-1.5">
        {STATUS_OPTIONS.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            active={status === option.value}
            onClick={() => update("status", option.value)}
          />
        ))}
      </div>

      <div className="ml-auto flex gap-1.5">
        {TYPE_OPTIONS.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            active={type === option.value}
            onClick={() => update("type", option.value)}
          />
        ))}
      </div>

      <select
        value={sort}
        onChange={(event) => update("sort", event.target.value)}
        aria-label="Sortierung"
        className="rounded-[var(--radius-chip)] border border-line bg-card px-2 py-1.5 text-[12.5px] text-ink-soft outline-none"
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
