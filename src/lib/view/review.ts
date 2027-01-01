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
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { selectAnswersSince } from "@/db/jobs";
import { selectOffers, type FoundOffer } from "@/db/offers";
import { products, reviewItems, type ReviewItemRow } from "@/db/schema";
import {
  matchAttribute,
  namedOnPage,
  type OfferStatement,
} from "@/lib/match/attributes";
import { learnableToken, parseUncertainReason } from "@/lib/match/reason";
import { containsName, containsTerm } from "@/lib/match/terms";
import { countPagesToOpen } from "@/lib/pipeline/look";
import { formatAmount } from "@/lib/price/format";
import { resolveOfferForSpec, type UnitResolution } from "@/lib/price/unit";
import { parseCandidate } from "@/lib/review/candidate";
import { listingKey, titlesOf, type OfferPage } from "@/lib/search/offer";
import { parseSpec, type ProductSpec } from "@/lib/spec";
import { attributeLabel, attributeValueLabel } from "@/lib/spec-labels";

import { formatMoment } from "./product";
import { loadRequest, NEWS_MS, type RequestView } from "./search";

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
  /** How the shop itself words it, where that is known and says more. */
  ownTitle: string | null;
  merchant: string;
  /** Somebody has looked at its page, and it is still a question. */
  lookedUp: boolean;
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

/** Looking on the pages of the offers for what their titles leave open. */
export interface LookupView extends RequestView {
  /** How many there are to open. Each takes one search. */
  pages: number;
}

export interface ProductQuestions {
  productId: number;
  productTitle: string;
  lookup: LookupView;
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
  /**
   * What a look at the pages has just settled for good. The product has no
   * questions left, and whoever asked for it would find it gone without a word.
   */
  cleared: { productId: number; productTitle: string; message: string }[];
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
  offer: OfferStatement,
  resolution: UnitResolution,
): ComparisonRow[] {
  const rows: ComparisonRow[] = [];
  const titles = titlesOf(offer);

  for (const [key, value] of Object.entries(spec.requiredAttributes)) {
    const wanted = attributeValueLabel(key, value);
    const verdict = matchAttribute(key, value, offer);
    // Without a matcher the wording is all there is to go by, and whether it
    // settles the matter is exactly what is being asked.
    const named =
      verdict === "satisfied" ||
      (verdict === null && titles.some((title) => containsTerm(title, value)));

    rows.push({
      label: attributeLabel(key),
      wanted,
      found: named
        ? wanted
        : (namedOnPage(key, offer.page) ??
          (verdict === "contradicted"
            ? "anders angegeben"
            : "nicht angegeben")),
      state: verdict === "satisfied" ? "ok" : "unclear",
    });
  }

  if (spec.brandAllowlist.length > 0) {
    const hit = spec.brandAllowlist.find((brand) =>
      titles.some((title) => containsName(title, brand)),
    );
    rows.push({
      label: "Marke",
      wanted: spec.brandAllowlist.join(", "),
      found: hit ?? "keine davon genannt",
      // Where others come into question as well, it leaves nothing open.
      state:
        hit === undefined && spec.matchRules.mustMatchBrand ? "unclear" : "ok",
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

/** What is asked about one product, and the offers that is about. */
interface Asked extends ProductQuestions {
  offers: ReadonlyMap<string, FoundOffer>;
}

function askedAbout(
  db: AppDatabase,
  productId: number,
  productTitle: string,
  now: Date,
): Asked {
  const rows = selectOffers(db, productId);
  return {
    productId,
    productTitle,
    lookup: {
      ...loadRequest(db, { kind: "look", productId }, now),
      pages: countPagesToOpen(rows),
    },
    specQuestion: [],
    offerQuestions: [],
    offers: new Map(rows.map((row) => [row.key, row])),
  };
}

export function loadReviewQueue(
  db: AppDatabase,
  now = new Date(),
): ReviewQueue {
  const open = selectJoined(db, STILL_ASKED);
  const byProduct = new Map<number, Asked>();

  for (const { item, productTitle, specJson } of open) {
    const { productId } = item;
    const questions =
      byProduct.get(productId) ?? askedAbout(db, productId, productTitle, now);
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
    const statement: OfferStatement = {
      rawTitle: offerTitle,
      secondHand: candidate?.secondHand ?? false,
      page: pageBehind(questions.offers, candidate),
    };
    const [ownTitle] = titlesOf(statement);
    // Asked again rather than remembered: the rules may have changed since.
    const resolution = resolveOfferForSpec(spec, {
      ...statement,
      price: candidate?.price ?? null,
    });
    questions.offerQuestions.push({
      id: item.id,
      offerTitle,
      ownTitle: ownTitle === offerTitle ? null : ownTitle,
      merchant,
      lookedUp: statement.page != null,
      price,
      url: candidate?.url ?? null,
      question: item.question,
      asked: formatMoment(item.createdAt),
      needsBundleCount: price !== null && resolution.verdict === "unknown",
      learnableToken: learnableToken(reason, offerTitle),
      comparison: buildComparison(spec, statement, resolution),
    });
  }

  return {
    products: [...byProduct.values()].map(({ offers: _, ...asked }) => asked),
    cleared: loadCleared(db, new Set(byProduct.keys()), now),
    answered: loadAnswered(db),
    openCount: open.length,
  };
}

/** What the page of the offer says that a question is about, if it is known. */
function pageBehind(
  offers: Asked["offers"],
  candidate: ReturnType<typeof parseCandidate>,
): OfferPage | null {
  if (candidate === null) return null;
  const rawTitle = candidate.title ?? "";
  const offer = offers.get(listingKey({ ...candidate, rawTitle }))?.offer;
  return offer?.rawTitle === rawTitle ? offer.page : null;
}

function loadCleared(
  db: AppDatabase,
  stillAsked: ReadonlySet<number>,
  now: Date,
): ReviewQueue["cleared"] {
  const latest = new Map<number, string>();
  const since = new Date(now.getTime() - NEWS_MS);
  for (const job of selectAnswersSince(db, "look", since)) {
    const { productId, message } = job;
    if (productId === null || message === null) continue;
    if (!stillAsked.has(productId) && !latest.has(productId)) {
      latest.set(productId, message);
    }
  }
  if (latest.size === 0) return [];
  return db
    .select({ productId: products.id, productTitle: products.title })
    .from(products)
    .where(inArray(products.id, [...latest.keys()]))
    .all()
    .map((product) => ({
      ...product,
      message: latest.get(product.productId)!,
    }));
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
