/**
 * Which offer is worth its price.
 *
 * The cheapest one is not always the one to buy. So a price is weighed: what is
 * well rated or of a good make may cost more, what is used has to cost less.
 * How much that counts is a setting of the product.
 *
 * Only the order and the recommendation follow from this. The target, the chart
 * and the notification go by the price as it is, because a price is a fact and
 * this is an opinion. Every number in here is chosen, not measured.
 */
import type { OfferReading } from "@/lib/assistant/reading";
import type { ReportVerdict } from "@/lib/assistant/verdict";
import { conditionOf } from "@/lib/match/attributes";
import { modelOf, type ModelName } from "@/lib/match/model";
import { containsName } from "@/lib/match/terms";
import { costOnBasis } from "@/lib/price/unit";
import { titlesOf, totalPriceOf, type RawOffer } from "@/lib/search/offer";
import type { ProductSpec, QualityPriority } from "@/lib/spec";
import { countOf, formatRating } from "@/lib/ui/text";

/** An offer that fits, at a price that can be compared. */
export interface Contender {
  offer: RawOffer;
  reading: OfferReading | null;
  /** Null where it could not be told, and for a product that is one model. */
  model: ModelName | null;
  /** On the target's basis. */
  value: number;
}

/** An offer as it is weighed, or null where it names no price. */
export function contenderOf(
  spec: ProductSpec,
  offer: RawOffer,
  reading: OfferReading | null,
  /** How many pieces the price covers. */
  bundleCount: number,
): Contender | null {
  const price = totalPriceOf(offer);
  if (price === null) return null;
  return {
    offer,
    reading,
    model: modelOf(spec, offer, reading),
    value: costOnBasis(
      { price, bundleCount },
      spec.quantity,
      spec.priceThreshold?.scope ?? "total",
    ),
  };
}

/** Something that speaks for or against an offer, in words. */
export interface Note {
  text: string;
  tone: "good" | "bad" | "neutral";
}

export interface Weighed<T> {
  contender: T;
  /** The price with everything else counted in. It orders and is never shown. */
  weight: number;
  /** About the product, the same for every offer of it. */
  quality: Note[];
  /** About this offer alone. */
  notes: Note[];
}

type Priced = Pick<
  ProductSpec,
  "type" | "quality" | "brandAllowlist" | "matchRules"
>;

/** How far quality may move a price. At 0.5 the best may cost a third more. */
const INFLUENCE: Record<QualityPriority, number> = {
  price: 0,
  balanced: 0.5,
  quality: 1,
};

// ---------------------------------------------------------------------------
// The product
// ---------------------------------------------------------------------------

/** What most things get, and how many ratings it takes to depart from that. */
const USUAL_STARS = 4.2;
const USUAL_COUNT = 15;

/** Hardly anything is rated outside of these two. */
const POOR_STARS = 3.5;
const GREAT_STARS = 4.8;

const TIER_SCORE = { high: 0.9, mid: 0.6, basic: 0.3 };
/** Where the title names no brand at all. Nobody stands for it then. */
const NO_BRAND_SCORE = 0.1;
const REPORT_SCORE: Record<ReportVerdict, number> = {
  good: 0.9,
  mixed: 0.5,
  bad: 0.1,
};

/** Of what nobody has said anything about: a little below the middle. */
const UNKNOWN_SCORE = 0.45;

const WEIGHT = { tier: 0.3, reports: 0.5, unknown: 0.2 };
const PREFERRED_BONUS = 0.25;

interface Quality {
  /** From 0 to 1, half is average. */
  score: number;
  notes: Note[];
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Five stars from three people say less than 4,6 from a thousand. */
function starsScore(stars: number, count: number): number {
  const settled =
    (USUAL_STARS * USUAL_COUNT + stars * count) / (USUAL_COUNT + count);
  return clamp((settled - POOR_STARS) / (GREAT_STARS - POOR_STARS));
}

function toneOf(score: number): Note["tone"] {
  return score >= 0.65 ? "good" : score < 0.4 ? "bad" : "neutral";
}

const REPORT_NOTE: Record<ReportVerdict, string> = {
  good: "Tests und Erfahrungen überwiegend gut",
  mixed: "Tests und Erfahrungen gemischt",
  bad: "Tests und Erfahrungen überwiegend schlecht",
};

/**
 * How good the product is, going by everything known about its offers: a used
 * one from eBay is as well rated as the new one at a shop.
 */
function qualityOf(
  spec: Priced,
  offers: readonly Contender[],
  report: ReportVerdict | null,
): Quality {
  const parts = [{ weight: WEIGHT.unknown, score: UNKNOWN_SCORE }];
  const notes: Note[] = [];

  const rated = offers
    .map(({ offer }) => ({ stars: offer.rating, count: offer.reviews ?? 0 }))
    .reduce((best, next) =>
      next.stars !== null && (best.stars === null || next.count > best.count)
        ? next
        : best,
    );
  if (rated.stars !== null && rated.count > 0) {
    const { stars, count } = rated;
    const score = starsScore(stars, count);
    parts.push({ weight: count / (count + USUAL_COUNT), score });
    notes.push({
      text: `${formatRating(stars)} Sterne aus ${countOf(count, "Bewertung", "Bewertungen")}`,
      tone: toneOf(score),
    });
  }

  if (report !== null) {
    const score = REPORT_SCORE[report];
    parts.push({ weight: WEIGHT.reports, score });
    notes.push({ text: REPORT_NOTE[report], tone: toneOf(score) });
  }

  // Where only these brands are let through, having one is no advantage.
  const preferred =
    !spec.matchRules.mustMatchBrand &&
    spec.brandAllowlist.some((brand) =>
      offers.some(({ offer }) =>
        titlesOf(offer).some((title) => containsName(title, brand)),
      ),
    );

  const read = offers.find(({ reading }) => reading?.tier != null)?.reading;
  if (read?.tier != null) {
    const brand = read.brand ?? "Die Marke";
    parts.push({ weight: WEIGHT.tier, score: TIER_SCORE[read.tier] });
    if (read.tier === "high") {
      notes.push({ text: `${brand} gilt hier als hochwertig`, tone: "good" });
    }
    if (read.tier === "basic") {
      notes.push({ text: `${brand} ist eine einfache Marke`, tone: "bad" });
    }
  } else if (
    spec.type === "category" &&
    !preferred &&
    // Of a title nobody has read it is not known whether it names one.
    offers.every(({ reading }) => reading !== null && reading.brand === null)
  ) {
    parts.push({ weight: WEIGHT.tier, score: NO_BRAND_SCORE });
    notes.push({ text: "Keine Marke genannt", tone: "bad" });
  }

  const total = parts.reduce((sum, { weight }) => sum + weight, 0);
  let score =
    parts.reduce((sum, part) => sum + part.weight * part.score, 0) / total;

  if (preferred) {
    score = clamp(score + PREFERRED_BONUS);
    notes.push({ text: "Von einer deiner Wunschmarken", tone: "good" });
  }

  return { score, notes };
}

// ---------------------------------------------------------------------------
// The single offer
// ---------------------------------------------------------------------------

/** What something used has to be cheaper by to be worth as much as new. */
const USED_DISCOUNT = 0.25;

const RISK = 1.05;
const FEW_RATINGS = 5;
const GOOD_SHARE = 97;
const POOR_SHOP_STARS = 3.5;

/** What there is to say about whoever sells it. */
function sellerNote({ seller }: RawOffer): Note | null {
  if (seller === null) return null;
  const { stars, positive, ratings } = seller;

  if (stars !== null) {
    return stars < POOR_SHOP_STARS && (ratings ?? 0) >= FEW_RATINGS
      ? {
          text: `Händler nur mit ${formatRating(stars)} Sternen bewertet`,
          tone: "bad",
        }
      : null;
  }
  if (ratings !== null && ratings < FEW_RATINGS) {
    return {
      text:
        ratings === 0
          ? "Verkäufer noch ohne Bewertung"
          : `Verkäufer mit erst ${countOf(ratings, "Bewertung", "Bewertungen")}`,
      tone: "bad",
    };
  }
  return positive !== null && positive < GOOD_SHARE
    ? {
        text: `Verkäufer nur zu ${Math.floor(positive)} % positiv bewertet`,
        tone: "bad",
      }
    : null;
}

// ---------------------------------------------------------------------------
// The order
// ---------------------------------------------------------------------------

/**
 * Orders offers by what they are worth, the best first.
 *
 * `reports` says what tests and buyers make of a model, by its key.
 */
export function weigh<T extends Contender>(
  spec: Priced,
  contenders: readonly T[],
  reports: ReadonlyMap<string, ReportVerdict> = new Map(),
): Weighed<T>[] {
  const influence = INFLUENCE[spec.quality.priority];

  // Of a product that is one model, every offer speaks for all of them.
  const groups = new Map<unknown, T[]>();
  for (const contender of contenders) {
    const group =
      spec.type === "concrete" ? "" : (contender.model?.key ?? contender);
    groups.set(group, [...(groups.get(group) ?? []), contender]);
  }

  return [...groups]
    .flatMap(([key, offers]) => {
      const report = typeof key === "string" ? reports.get(key) : undefined;
      const quality = qualityOf(spec, offers, report ?? null);

      return offers.map((contender): Weighed<T> => {
        const { offer, value } = contender;
        const used = conditionOf(offer) === "used";
        const seller = sellerNote(offer);

        const factor =
          (1 + influence * (0.5 - quality.score)) *
          (used ? 1 / (1 - USED_DISCOUNT) : 1) *
          (seller?.tone === "bad" ? RISK : 1);

        return {
          contender,
          weight: influence === 0 ? value : value * factor,
          quality: quality.notes,
          notes: seller === null ? [] : [seller],
        };
      });
    })
    .sort(
      (a, b) => a.weight - b.weight || a.contender.value - b.contender.value,
    );
}

/** What the setting does, for the screen that shows the recommendation. */
export const PRIORITY_MEANING: Record<QualityPriority, string> = {
  price: "Nur der Preis zählt.",
  balanced:
    "Bewertungen, Marke und Verkäufer zählen mit. Sehr Gutes darf bis zu einem Drittel mehr kosten, Gebrauchtes muss ein Viertel billiger sein.",
  quality:
    "Qualität geht vor. Sehr Gutes darf bis zum Doppelten kosten, Gebrauchtes muss ein Viertel billiger sein.",
};
