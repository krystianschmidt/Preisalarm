/**
 * A specification in rows, the same wherever one is shown.
 *
 * The chat's panel is what the user agrees to, the detail screen is what they
 * agreed to. Worded separately the two drifted apart: the panel said nothing
 * about the condition, so a product could turn away every used offer without
 * that ever having been on the screen where it was approved.
 */
import { formatPriceWithUnit, makePriceView } from "@/lib/price/format";
import {
  usedLimitOf,
  usedQueryOf,
  type ProductSpec,
  type QualityPriority,
} from "@/lib/spec";
import {
  attributeLabel,
  attributeValueLabel,
  conditionLabel,
} from "@/lib/spec-labels";
import { formatRating } from "@/lib/ui/text";

export interface SpecEntry {
  label: string;
  value: string;
  /** Meaning prepared by the server where showing a value could over-promise. */
  note?: string;
}

/** What the rules leave alone and the assistant reads. */
const DESCRIPTIVE = "Liest nur die KI-Hilfe";

const PRIORITIES: Record<QualityPriority, string> = {
  price: "nur der Preis zählt",
  balanced: "Preis und Qualität",
  quality: "Qualität vor Preis",
};

function describeSources(spec: ProductSpec): string {
  const { ebay, classifieds, stores } = spec.sources;
  return [
    "Google Shopping",
    ebay && "eBay",
    classifieds && "Kleinanzeigen",
    stores && "alle Händler zum besten Treffer",
  ]
    .filter(Boolean)
    .join(", ");
}

export function describeSpec(
  spec: ProductSpec,
  /**
   * Tokens the specification carries because a review answer put them there,
   * read from `review_items.learned_token`.
   *
   * Real provenance rather than an inference: guessing from its shape which
   * token "looks learned" would put a label on the screen that the data does
   * not support.
   */
  learnedTokens: readonly string[] = [],
): SpecEntry[] {
  const { matchRules, priceThreshold, quality } = spec;
  /** Every amount is meant on the target's basis. */
  const price = (amount: number) =>
    formatPriceWithUnit(
      makePriceView({
        amount,
        quantity: spec.quantity,
        basis: priceThreshold?.scope ?? "total",
        currency: priceThreshold?.currency ?? "EUR",
      }),
    );

  const entries: SpecEntry[] = [
    {
      label: "Gesucht wird",
      value:
        spec.type === "category" ? "eine Produktart" : "ein bestimmtes Modell",
    },
    { label: "Produktart", value: spec.category },
  ];
  if (spec.notes.trim() !== "") {
    entries.push({
      label: "Worauf es ankommt",
      value: spec.notes,
      note: DESCRIPTIVE,
    });
  }

  for (const [key, value] of Object.entries(spec.requiredAttributes)) {
    // The condition has a row of its own below. Only a stored specification
    // that contradicts itself needs both.
    if (key === "condition" && value === spec.condition) continue;
    entries.push({
      label: attributeLabel(key),
      value: attributeValueLabel(key, value),
    });
  }

  const optional = Object.entries(spec.optionalAttributes).map(
    ([key, value]) =>
      `${attributeLabel(key)}: ${attributeValueLabel(key, value)}`,
  );
  if (optional.length > 0) {
    entries.push({
      label: "Weitere Merkmale",
      value: optional.join(" · "),
      note: DESCRIPTIVE,
    });
  }

  if (spec.brandAllowlist.length > 0) {
    entries.push({
      label: "Marken",
      value: spec.brandAllowlist.join(", "),
      note: matchRules.mustMatchBrand
        ? "Andere fallen weg"
        : "Zählen bei der Empfehlung mehr",
    });
  }

  entries.push(
    { label: "Menge", value: `${spec.quantity} Stück` },
    { label: "Zustand", value: conditionLabel(spec.condition) },
    {
      label: "Preisziel",
      value:
        priceThreshold === undefined
          ? "kein Ziel, es wird nur beobachtet"
          : price(priceThreshold.amount),
    },
  );
  const usedLimit = usedLimitOf(spec);
  if (usedLimit !== undefined) {
    entries.push({ label: "Gebraucht höchstens", value: price(usedLimit) });
  }
  entries.push({
    label: "Empfehlung",
    value: PRIORITIES[quality.priority],
    ...(quality.minRating === undefined
      ? {}
      : { note: `Unter ${formatRating(quality.minRating)} Sternen fällt weg` }),
  });

  // A rule that appears on no screen is a constraint the user cannot notice,
  // review or withdraw: it shows up only as offers that stop appearing.
  if (matchRules.mustInclude.length > 0) {
    entries.push({
      label: "Muss im Titel stehen",
      value: matchRules.mustInclude.join(", "),
    });

    const learned = matchRules.mustInclude.filter((token) =>
      learnedTokens.includes(token),
    );
    if (learned.length > 0) {
      entries.push({ label: "Davon aus Antworten", value: learned.join(", ") });
    }
  }
  const lists: [string, readonly string[]][] = [
    ["Eins davon im Titel", matchRules.mustIncludeAny],
    ["Darf nicht im Titel stehen", matchRules.mustExclude],
    ["Nicht bei", matchRules.excludeMerchants],
  ];
  for (const [label, values] of lists) {
    if (values.length > 0) entries.push({ label, value: values.join(", ") });
  }

  entries.push(
    { label: "Gesucht bei", value: describeSources(spec) },
    { label: "Suchanfragen", value: spec.searchQueries.join(" · ") },
  );
  if (spec.sources.ebay || spec.sources.classifieds) {
    entries.push({
      label: "Suchworte für Gebrauchtes",
      value: usedQueryOf(spec),
    });
  }

  return entries;
}
