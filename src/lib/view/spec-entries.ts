/**
 * A specification in rows, the same wherever one is shown.
 *
 * The chat's panel is what the user agrees to, the detail screen is what they
 * agreed to. Worded separately the two drifted apart: the panel said nothing
 * about the condition, so a product could turn away every used offer without
 * that ever having been on the screen where it was approved.
 */
import { formatPriceWithUnit, makePriceView } from "@/lib/price/format";
import type { ProductSpec } from "@/lib/spec";
import {
  attributeLabel,
  attributeValueLabel,
  conditionLabel,
} from "@/lib/spec-labels";

export interface SpecEntry {
  label: string;
  value: string;
  /** Meaning prepared by the server where showing a value could over-promise. */
  note?: string;
}

const NOT_CHECKED = "Beschreibend, nicht geprüft";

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
  const { matchRules, priceThreshold } = spec;
  const entries: SpecEntry[] = [
    { label: "Typ", value: spec.type === "category" ? "Kategorie" : "Konkret" },
    { label: "Kategorie", value: spec.category },
  ];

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
      note: NOT_CHECKED,
    });
  }

  if (spec.brandAllowlist.length > 0) {
    entries.push({
      label: "Marken",
      value: spec.brandAllowlist.join(", "),
      // Without the rule the list turns nothing away.
      ...(matchRules.mustMatchBrand ? {} : { note: NOT_CHECKED }),
    });
  }

  entries.push(
    { label: "Menge", value: `${spec.quantity} Stück` },
    { label: "Zustand", value: conditionLabel(spec.condition) },
    {
      label: "Preisziel",
      value:
        priceThreshold === undefined
          ? "kein Ziel — wird verfolgt, meldet aber nicht"
          : formatPriceWithUnit(
              makePriceView({
                amount: priceThreshold.amount,
                quantity: spec.quantity,
                basis: priceThreshold.scope,
                currency: priceThreshold.currency,
              }),
            ),
    },
  );

  // A rule that appears on no screen is a constraint the user cannot notice,
  // review or withdraw: it shows up only as offers that stop appearing.
  if (matchRules.mustInclude.length > 0) {
    entries.push({
      label: "Pflichtbegriffe",
      value: matchRules.mustInclude.join(", "),
    });

    const learned = matchRules.mustInclude.filter((token) =>
      learnedTokens.includes(token),
    );
    if (learned.length > 0) {
      entries.push({ label: "Davon aus Antworten", value: learned.join(", ") });
    }
  }
  if (matchRules.mustMatchBrand && spec.brandAllowlist.length > 0) {
    entries.push({ label: "Marke muss passen", value: "ja" });
  }

  entries.push({
    label: "Suchanfragen",
    value: spec.searchQueries.join(" · "),
  });

  return entries;
}
