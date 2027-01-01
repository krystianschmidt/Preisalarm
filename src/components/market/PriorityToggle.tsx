"use client";

import { setPriorityAction } from "@app/produkte/actions";
import { useAction } from "@/components/ui/useAction";
import type { QualityPriority } from "@/lib/spec";

const PRIORITIES: { value: QualityPriority; label: string }[] = [
  { value: "price", label: "Nur der Preis" },
  { value: "balanced", label: "Ausgewogen" },
  { value: "quality", label: "Qualität zuerst" },
];

/** What counts for the recommendation. It turns no offer away. */
export function PriorityToggle({
  productId,
  priority,
}: {
  productId: number;
  priority: QualityPriority;
}) {
  const { pending, run } = useAction();

  return (
    <div
      role="group"
      aria-label="Was bei der Empfehlung zählt"
      className="flex rounded-[var(--radius-control)] bg-line-soft p-0.5"
    >
      {PRIORITIES.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={value === priority}
          disabled={pending || value === priority}
          onClick={() =>
            run(() => setPriorityAction(productId, value), `Zählt: ${label}`)
          }
          className={[
            "min-h-9 flex-1 rounded-[var(--radius-chip)] px-2.5 text-[12px] font-semibold whitespace-nowrap md:min-h-7",
            value === priority
              ? "bg-card text-ink-strong shadow-[var(--shadow-card)]"
              : "text-ink-soft hover:text-ink-strong",
          ].join(" ")}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
