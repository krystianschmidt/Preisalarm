/**
 * The review queue, prepared for rendering.
 *
 * Two shapes, because there are two kinds of question and only one of them is
 * about an offer:
 *
 * - An **offer question** can be answered by looking at the candidate. It gets
 *   a card with confirm/reject.
 * - A **specification question** (`not-discriminating`) cannot. The product is
 *   defined too loosely to judge anything, so every one of its offers raises
 *   the identical question. Answering those one by one would be a treadmill
 *   that never shortens, so they collapse into a single entry per product
 *   whose only action is editing the product.
 *
 * The price is carried **as the merchant published it**. No per-unit
 * conversion and no delta against the target: the unit is frequently the very
 * thing in doubt, and a derived figure would be an invented number presented
 * with the authority of a computed one.
 */
import { and, eq, desc } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { products, reviewItems } from "@/db/schema";
import { parseUncertainReason } from "@/lib/match/reason";
import { formatAmount } from "@/lib/price/format";
import { parseCandidate } from "@/lib/review/candidate";
import { parseSpec, type ProductSpec } from "@/lib/spec";

import { formatMoment } from "./product";

export interface ComparisonRow {
  label: string;
  wanted: string;
  found: string;
  /** `unclear` is the attribute the question is actually about. */
  state: "ok" | "unclear";
}

export interface OfferQuestion {
  id: number;
  productId: number;
  productTitle: string;
  offerTitle: string;
  merchant: string;
  /** Exactly what the merchant stated, or null when there is no price. */
  price: string | null;
  url: string | null;
  question: string;
  asked: string;
  /** The user must state the unit before this can be confirmed. */
  needsBundleCount: boolean;
  /**
   * A token from the offer title that a confirmation could turn into a rule.
   * Null when nothing generalises, in which case the option is not offered —
   * a checkbox that quietly does nothing is worse than no checkbox.
   */
  learnableToken: string | null;
  comparison: ComparisonRow[];
}

export interface SpecQuestion {
  productId: number;
  productTitle: string;
  /** Every item this entry stands for, so answering clears all of them. */
  reviewItemIds: number[];
  /** Shown as evidence, so a misclassified reason is still visible. */
  offers: { title: string; merchant: string; price: string | null }[];
}

export interface AnsweredQuestion {
  id: number;
  productId: number;
  productTitle: string;
  offerTitle: string;
  decision: "confirmed" | "rejected" | "spec-amended";
  decisionLabel: string;
  decidedAt: string;
}

export interface ReviewQueue {
  offerQuestions: OfferQuestion[];
  specQuestions: SpecQuestion[];
  answered: AnsweredQuestion[];
  /** Every open item, including those folded into a specification question. */
  openCount: number;
}

const DECISION_LABELS: Record<AnsweredQuestion["decision"], string> = {
  confirmed: "Angenommen",
  rejected: "Verworfen",
  "spec-amended": "Spezifikation angepasst",
};

const UNKNOWN_TITLE = "Ohne Titel";
const UNKNOWN_MERCHANT = "Unbekannter Händler";

// ---------------------------------------------------------------------------
// Soll/Ist
// ---------------------------------------------------------------------------

const ATTRIBUTE_LABELS: Record<string, string> = {
  size: "Größe",
  season: "Saison",
  condition: "Zustand",
  load_index: "Lastindex",
  speed_rating: "Geschwindigkeitsindex",
};

function label(key: string): string {
  return ATTRIBUTE_LABELS[key] ?? key;
}

/**
 * A plain comparison of what the specification wants against what the title
 * says, so the user can decide without opening the offer.
 *
 * Deliberately a substring check and nothing cleverer: this is a reading aid,
 * not a second matcher. A verdict computed differently here than in
 * `classifyOffer` would be a second opinion nobody asked for, and the two
 * would drift.
 */
function buildComparison(
  spec: ProductSpec,
  offerTitle: string,
  uncertainAttribute: string | null,
): ComparisonRow[] {
  const haystack = offerTitle.toLowerCase();
  const rows: ComparisonRow[] = [];

  for (const [key, wanted] of Object.entries(spec.requiredAttributes)) {
    rows.push({
      label: label(key),
      wanted,
      found: haystack.includes(wanted.toLowerCase())
        ? wanted
        : "nicht im Titel",
      state:
        key === uncertainAttribute
          ? "unclear"
          : haystack.includes(wanted.toLowerCase())
            ? "ok"
            : "unclear",
    });
  }

  if (spec.brandAllowlist.length > 0) {
    const hit = spec.brandAllowlist.find((brand) =>
      haystack.includes(brand.toLowerCase()),
    );
    rows.push({
      label: "Marke",
      wanted: spec.brandAllowlist.join(", "),
      found: hit ?? "keine erkannt",
      state: hit === undefined ? "unclear" : "ok",
    });
  }

  rows.push({
    label: "Menge",
    wanted: `${spec.quantity} Stück`,
    found: "siehe Angebot",
    state: "ok",
  });

  return rows;
}

/**
 * The token a confirmation could learn, or null.
 *
 * Only the attribute the question is about: learning something the user was
 * never asked about would put a rule in the specification that they did not
 * agree to. Returns null unless that value actually appears in the title,
 * because a rule no offer satisfies would silently reject everything.
 */
function learnableToken(
  offerTitle: string,
  uncertainRequired: string | null,
): string | null {
  if (uncertainRequired === null) return null;
  return offerTitle.toLowerCase().includes(uncertainRequired.toLowerCase())
    ? uncertainRequired
    : null;
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

interface Joined {
  item: typeof reviewItems.$inferSelect;
  productTitle: string;
  specJson: string;
}

function selectJoined(db: AppDatabase, status: "open" | "resolved"): Joined[] {
  return db
    .select({
      item: reviewItems,
      productTitle: products.title,
      specJson: products.specJson,
    })
    .from(reviewItems)
    .innerJoin(products, eq(reviewItems.productId, products.id))
    .where(eq(reviewItems.status, status))
    .orderBy(desc(reviewItems.createdAt))
    .all();
}

export function loadReviewQueue(db: AppDatabase): ReviewQueue {
  const open = selectJoined(db, "open");

  const offerQuestions: OfferQuestion[] = [];
  const specGroups = new Map<number, SpecQuestion>();

  for (const { item, productTitle, specJson } of open) {
    const candidate = parseCandidate(item.candidateJson);
    const reason = parseUncertainReason(item.reasonRule, item.reasonDetail);

    const offerTitle = candidate?.title ?? UNKNOWN_TITLE;
    const merchant = candidate?.merchant ?? UNKNOWN_MERCHANT;
    const price =
      candidate?.price != null
        ? formatAmount(candidate.price, candidate.currency ?? "EUR")
        : null;

    if (reason?.rule === "not-discriminating") {
      const group = specGroups.get(item.productId) ?? {
        productId: item.productId,
        productTitle,
        reviewItemIds: [],
        offers: [],
      };
      group.reviewItemIds.push(item.id);
      group.offers.push({ title: offerTitle, merchant, price });
      specGroups.set(item.productId, group);
      continue;
    }

    const uncertainAttribute =
      reason?.rule === "uncheckable-attribute" ? reason.attribute : null;
    const uncertainRequired =
      reason?.rule === "uncheckable-attribute" ? reason.required : null;

    offerQuestions.push({
      id: item.id,
      productId: item.productId,
      productTitle,
      offerTitle,
      merchant,
      price,
      url: candidate?.url ?? null,
      question: item.question,
      asked: formatMoment(item.createdAt),
      // The unit is in doubt exactly when the classification resolved none.
      needsBundleCount: candidate?.bundleCount == null,
      learnableToken: learnableToken(offerTitle, uncertainRequired),
      comparison: buildComparison(
        parseSpec(specJson),
        offerTitle,
        uncertainAttribute,
      ),
    });
  }

  return {
    offerQuestions,
    specQuestions: [...specGroups.values()],
    answered: loadAnswered(db),
    openCount: open.length,
  };
}

function loadAnswered(db: AppDatabase): AnsweredQuestion[] {
  return selectJoined(db, "resolved")
    .filter((row) => row.item.decision !== null)
    .map(({ item, productTitle }) => {
      const decision = item.decision as AnsweredQuestion["decision"];
      return {
        id: item.id,
        productId: item.productId,
        productTitle,
        offerTitle: parseCandidate(item.candidateJson)?.title ?? UNKNOWN_TITLE,
        decision,
        decisionLabel: DECISION_LABELS[decision],
        decidedAt: item.decidedAt === null ? "—" : formatMoment(item.decidedAt),
      };
    });
}

/** The sidebar badge and the dashboard KPI both count open questions. */
export function countOpenReviews(db: AppDatabase): number {
  return db
    .select({ id: reviewItems.id })
    .from(reviewItems)
    .where(and(eq(reviewItems.status, "open")))
    .all().length;
}
