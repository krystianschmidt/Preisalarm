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
 * Both stand under their product, because that is what somebody has in mind
 * while answering.
 *
 * The price is what has to be paid for the offer as it stands. No per-unit
 * conversion and no delta against the target: the unit is frequently the very
 * thing in doubt, and a derived figure would be an invented number presented
 * with the authority of a computed one.
 */
import { and, count, desc, eq, ne } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { products, reviewItems, type ReviewItemRow } from "@/db/schema";
import { matchAttribute } from "@/lib/match/attributes";
import { learnableToken, parseUncertainReason } from "@/lib/match/reason";
import { containsName, containsTerm } from "@/lib/match/terms";
import { formatAmount } from "@/lib/price/format";
import { resolveOfferForSpec, type UnitResolution } from "@/lib/price/unit";
import { parseCandidate, type ReviewCandidate } from "@/lib/review/candidate";
import { parseSpec, type ProductSpec } from "@/lib/spec";
import { attributeLabel, attributeValueLabel } from "@/lib/spec-labels";

import { formatMoment } from "./product";

export interface ComparisonRow {
  label: string;
  wanted: string;
  found: string;
  /** `unclear` is what the offer does not say, so what to look for in it. */
  state: "ok" | "unclear";
}

export interface OfferQuestion {
  id: number;
  offerTitle: string;
  merchant: string;
  /** With shipping where it is known, or null when there is no price. */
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

/** The offers nobody can judge, because the product says too little. */
export type SpecQuestion = {
  id: number;
  title: string;
  merchant: string;
  price: string | null;
}[];

export interface ProductQuestions {
  productId: number;
  productTitle: string;
  /** Empty where the product is described well enough. */
  specQuestion: SpecQuestion;
  offerQuestions: OfferQuestion[];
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
  products: ProductQuestions[];
  answered: AnsweredQuestion[];
  /** Every open item, including those folded into a specification question. */
  openCount: number;
}

const DECISION_LABELS: Record<AnsweredQuestion["decision"], string> = {
  confirmed: "Angenommen",
  rejected: "Verworfen",
  "spec-amended": "Produkt angepasst",
};

const UNKNOWN_TITLE = "Ohne Titel";
const UNKNOWN_MERCHANT = "Unbekannter Händler";

// ---------------------------------------------------------------------------
// Soll/Ist
// ---------------------------------------------------------------------------

/**
 * What the specification wants against what the offer says, so the user can
 * decide without opening it.
 *
 * Asks the matchers the filter asks. A plain search for the value in the title
 * used to stand here, and it was the second opinion nobody wanted: a title
 * saying „205/55R16“ had passed the filter and was marked as not stating the
 * size.
 */
function buildComparison(
  spec: ProductSpec,
  offerTitle: string,
  candidate: ReviewCandidate | null,
  resolution: UnitResolution,
): ComparisonRow[] {
  const rows: ComparisonRow[] = [];

  for (const [key, value] of Object.entries(spec.requiredAttributes)) {
    const wanted = attributeValueLabel(key, value);
    const verdict = matchAttribute(key, value, {
      rawTitle: offerTitle,
      secondHand: candidate?.secondHand ?? false,
    });
    // Without a matcher the wording is all there is to go by, and whether it
    // settles the matter is exactly what is being asked.
    const named =
      verdict === "satisfied" ||
      (verdict === null && containsTerm(offerTitle, value));

    rows.push({
      label: attributeLabel(key),
      wanted,
      found: named
        ? wanted
        : verdict === "contradicted"
          ? "anders angegeben"
          : "nicht angegeben",
      state: verdict === "satisfied" ? "ok" : "unclear",
    });
  }

  if (spec.brandAllowlist.length > 0) {
    const hit = spec.brandAllowlist.find((brand) =>
      containsName(offerTitle, brand),
    );
    rows.push({
      label: "Marke",
      wanted: spec.brandAllowlist.join(", "),
      found: hit ?? "keine erkannt",
      state: hit === undefined ? "unclear" : "ok",
    });
  }

  const counted = resolution.verdict === "resolved";
  rows.push({
    label: "Menge",
    wanted: `${spec.quantity} Stück`,
    found: counted ? `${resolution.bundleCount} Stück` : "unklar",
    state: counted ? "ok" : "unclear",
  });

  return rows;
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

interface Joined {
  item: ReviewItemRow;
  productTitle: string;
  specJson: string;
}

/** Nobody needs the answer about something that is bought, unless it was not. */
const STILL_ASKED = and(
  eq(reviewItems.status, "open"),
  ne(products.status, "done"),
);

function selectJoined(db: AppDatabase, which: typeof STILL_ASKED): Joined[] {
  return db
    .select({
      item: reviewItems,
      productTitle: products.title,
      specJson: products.specJson,
    })
    .from(reviewItems)
    .innerJoin(products, eq(reviewItems.productId, products.id))
    .where(which)
    .orderBy(desc(reviewItems.createdAt))
    .all();
}

export function loadReviewQueue(db: AppDatabase): ReviewQueue {
  const open = selectJoined(db, STILL_ASKED);
  const byProduct = new Map<number, ProductQuestions>();

  for (const { item, productTitle, specJson } of open) {
    const { productId } = item;
    const questions = byProduct.get(productId) ?? {
      productId,
      productTitle,
      specQuestion: [],
      offerQuestions: [],
    };
    byProduct.set(productId, questions);

    const candidate = parseCandidate(item.candidateJson);
    const reason = parseUncertainReason(item.reasonRule, item.reasonDetail);

    const offerTitle = candidate?.title ?? UNKNOWN_TITLE;
    const merchant = candidate?.merchant ?? UNKNOWN_MERCHANT;
    const price =
      candidate?.price != null
        ? formatAmount(candidate.price, candidate.currency ?? "EUR")
        : null;

    if (reason?.rule === "not-discriminating") {
      questions.specQuestion.push({
        id: item.id,
        title: offerTitle,
        merchant,
        price,
      });
      continue;
    }

    const spec = parseSpec(specJson);
    // Asked again rather than remembered: the rules may have changed since.
    const resolution = resolveOfferForSpec(spec, {
      price: candidate?.price ?? null,
      rawTitle: offerTitle,
    });
    questions.offerQuestions.push({
      id: item.id,
      offerTitle,
      merchant,
      price,
      url: candidate?.url ?? null,
      question: item.question,
      asked: formatMoment(item.createdAt),
      needsBundleCount: price !== null && resolution.verdict === "unknown",
      learnableToken: learnableToken(reason, offerTitle),
      comparison: buildComparison(spec, offerTitle, candidate, resolution),
    });
  }

  return {
    products: [...byProduct.values()],
    answered: loadAnswered(db),
    openCount: open.length,
  };
}

function loadAnswered(db: AppDatabase): AnsweredQuestion[] {
  return selectJoined(db, eq(reviewItems.status, "resolved"))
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

/** For the sidebar and the dashboard, which show the same number. */
export function countOpenReviews(db: AppDatabase): number {
  const row = db
    .select({ open: count() })
    .from(reviewItems)
    .innerJoin(products, eq(reviewItems.productId, products.id))
    .where(STILL_ASKED)
    .get();
  return row?.open ?? 0;
}
