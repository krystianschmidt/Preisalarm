/**
 * Status badge tokens, from the design handoff.
 *
 * Label and colours live together so a status cannot be rendered with the
 * wrong wording or the wrong colour pair at one call site.
 */
export type ProductStatusToken =
  "aktiv" | "ziel" | "pausiert" | "gekauft" | "review" | "definition";

export interface StatusBadge {
  label: string;
  /** Tailwind classes, drawn from the theme tokens in app/globals.css. */
  className: string;
}

export const STATUS_BADGES: Record<ProductStatusToken, StatusBadge> = {
  aktiv: {
    label: "Aktiv",
    className: "text-good-strong bg-good-tint",
  },
  ziel: {
    label: "Ziel erreicht",
    className: "text-good-strong bg-good-tint-strong",
  },
  pausiert: {
    label: "Pausiert",
    className: "text-neutral-ink bg-neutral-tint",
  },
  gekauft: {
    label: "Gekauft",
    className: "text-accent-deep bg-accent-violet-tint",
  },
  review: {
    label: "Frage offen",
    className: "text-warn-deep bg-warn-tint",
  },
  definition: {
    label: "In Definition",
    className: "text-accent-deep bg-accent-violet-tint",
  },
};

export interface TypeBadge {
  label: string;
  className: string;
}

export const TYPE_BADGES: Record<"category" | "concrete", TypeBadge> = {
  category: {
    label: "Produktart",
    className: "text-accent-deep bg-accent-violet-tint",
  },
  concrete: {
    label: "Modell",
    className: "text-ink-muted bg-line-softer",
  },
};
