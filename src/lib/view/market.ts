/**
 * What can be bought today, and which of it is worth its price.
 *
 * Built from the offers on record, which `settle` keeps in step with the rules
 * and the user's answers. Nothing is judged a second time here.
 */
import type { DbExecutor } from "@/db/index";
import { selectModels, THE_PRODUCT, type KnownModel } from "@/db/models";
import { selectOffers, type FoundOffer } from "@/db/offers";
import { valueOf } from "@/lib/alert/news";
import { conditionOf } from "@/lib/match/attributes";
import type { Verdict } from "@/lib/match/decide";
import { canBeSetAside } from "@/lib/match/filter";
import { containsName } from "@/lib/match/terms";
import { variantIn } from "@/lib/match/variant";
import { validReading, type Standing } from "@/lib/pipeline/situation";
import {
  describeShipping,
  formatAmount,
  formatPriceWithUnit,
  makePaidPriceView,
  makePriceView,
  type PriceView,
} from "@/lib/price/format";
import { resolveOfferForSpec } from "@/lib/price/unit";
import { strikinglyBelow, usualPriceAmong } from "@/lib/price/usual";
import { titlesOf, totalPriceOf, type RawOffer } from "@/lib/search/offer";
import type { QualityPriority } from "@/lib/spec";
import {
  EVERY_OFFER,
  type ConditionFilter,
  type OfferFilter,
} from "@/lib/ui/offer-filter";
import {
  contenderOf,
  PRIORITY_MEANING,
  weigh,
  type Contender,
  type Note,
  type Weighed,
} from "@/lib/weigh";

import { formatDay, formatWhen } from "./when";

export interface OfferView {
  id: number;
  title: string;
  /** What tells it from others of the same model. */
  variant: string | null;
  merchant: string;
  /** What has to be paid for this offer, with shipping where it is known. */
  price: PriceView;
  /** The same on the target's basis, where that is another amount. */
  comparable: PriceView | null;
  shipping: string;
  condition: "new" | "used" | null;
  targetReached: boolean;
  url: string | null;
  /** The shop's own page, if `url` leads to the search engine. */
  shopUrl: string | null;
  /** Set where the last search got no answer from this source. */
  staleSince: string | null;
  notes: Note[];
}

export interface ModelView {
  /** Null where it could not be told which model an offer is of. */
  key: string | null;
  name: string;
  quality: Note[];
  /** The best first. */
  offers: OfferView[];
  /** The cheapest of each kind. Null where there is none. */
  cheapestNew: PriceView | null;
  cheapestUsed: PriceView | null;
}

export interface Recommendation {
  label: string;
  model: string;
  offer: OfferView;
  /** What speaks for and against it. Never empty: nothing known is said too. */
  reasons: Note[];
  /** Against the cheapest one, for whoever wonders why it is not that. */
  surcharge: string | null;
}

/** An advertisement, or a listing with more than one price. */
export interface AdView {
  id: number;
  title: string;
  /** What is asked. Null where the search did not say. */
  price: PriceView | null;
  /** It is the lowest of several. */
  isFrom: boolean;
  /** „VB“ */
  negotiable: boolean;
  targetReached: boolean;
  /** „Kleinanzeigen · 10115 Berlin - Mitte · nur Abholung · vom 28.12.“ */
  origin: string;
  /** What the title leaves open, in a sentence. */
  doubt: string | null;
  notes: Note[];
  url: string | null;
}

export interface SortedOutView {
  id: number;
  title: string;
  merchant: string;
  price: string | null;
  /** Null where the group says it already. */
  reason: string | null;
  /** Whoever takes it in has to say what the price covers. */
  needsBundleCount: boolean;
  url: string | null;
}

/** What was sorted out for the same reason. */
export interface SortedOutGroup {
  reason: string;
  /**
   * `reset`   the user said no, and takes that back
   * `accept`  a rule or the assistant did, and is overruled
   * `none`    no answer turns this into a price that can be compared
   */
  remedy: "reset" | "accept" | "none";
  offers: SortedOutView[];
}

/** One of several that come into question, and what it costs at least. */
export interface VariantView {
  name: string;
  /** Null where none of it is of the chosen condition. */
  from: PriceView | null;
}

export interface MarketView {
  /** The best one first, then what else is worth knowing. */
  recommended: Recommendation[];
  priority: QualityPriority;
  priorityMeaning: string;
  /**
   * What the product usually costs. Null while too little is known, and for a
   * kind of product: there each one has a price of its own.
   */
  usual: PriceView | null;
  models: ModelView[];
  /** The cheapest first. Empty where there is nothing to choose between. */
  variants: VariantView[];
  /** How many offers of the chosen variant fit, of each condition. */
  counts: Record<ConditionFilter, number>;
  /** As it is applied: a variant nobody offers counts as not chosen. */
  filter: OfferFilter;
  /** The cheapest first, then those without a price, the latest first. */
  ads: AdView[];
  /** The user's own first, then the largest group. */
  sortedOut: SortedOutGroup[];
  excludedModels: { key: string; name: string }[];
  /** False until a search has brought anything at all. */
  searched: boolean;
}

// ---------------------------------------------------------------------------
// One offer
// ---------------------------------------------------------------------------

const NO_MERCHANT = "Unbekannter Händler";

/** A contender that still knows which row it came from. */
interface Listed extends Contender {
  row: FoundOffer;
  bundleCount: number;
}

/** „vom 28.12.“, „von gestern“ */
function describePosted(day: string, now: Date): string {
  const posted = formatDay(new Date(`${day}T12:00`), now);
  return `${/^\d/.test(posted) ? "vom" : "von"} ${posted}`;
}

/** „10115 Berlin - Mitte · nur Abholung · vom 28.12.“ */
function describeAd(
  { place, postedOn, pickupOnly }: RawOffer,
  now: Date,
): string[] {
  return [
    place,
    pickupOnly === null ? null : pickupOnly ? "nur Abholung" : "mit Versand",
    postedOn === null ? null : describePosted(postedOn, now),
  ].filter((part) => part !== null);
}

/** Rules that say something else about every single offer. */
const WORDED_ANEW: Record<string, string> = {
  assistant: "Laut KI-Hilfe etwas anderes",
  lookalike: "Zubehör, Defektes oder etwas anderes",
  "not-worth-asking": "Unklar und weit über deinem Preisziel",
};

function presentSortedOut(
  row: FoundOffer,
  quantity: number,
  currency: string,
): SortedOutView {
  const { merchant, url } = row.offer;
  const price = totalPriceOf(row.offer);
  return {
    id: row.id,
    title: titlesOf(row.offer)[0],
    merchant: merchant ?? NO_MERCHANT,
    // In its own currency: that may be the very reason it is here.
    price:
      price === null
        ? null
        : formatAmount(price, row.offer.currency ?? currency),
    reason: Object.hasOwn(WORDED_ANEW, row.rule ?? "") ? row.reason : null,
    needsBundleCount:
      price !== null &&
      resolveOfferForSpec({ quantity }, { ...row.offer, price }).verdict ===
        "unknown",
    url,
  };
}

function groupSortedOut(
  rows: readonly FoundOffer[],
  quantity: number,
  currency: string,
): SortedOutGroup[] {
  const groups = new Map<string, SortedOutGroup>();
  for (const row of rows) {
    const reason = WORDED_ANEW[row.rule ?? ""] ?? row.reason ?? "";
    const group = groups.get(reason) ?? {
      reason,
      remedy:
        row.verdict === "excluded"
          ? "reset"
          : canBeSetAside({ rule: row.rule })
            ? "accept"
            : "none",
      offers: [],
    };
    group.offers.push(presentSortedOut(row, quantity, currency));
    groups.set(reason, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(b.remedy === "reset") - Number(a.remedy === "reset") ||
      b.offers.length - a.offers.length,
  );
}

// ---------------------------------------------------------------------------
// The recommendation
// ---------------------------------------------------------------------------

const isUsed = ({ offer }: Contender) => conditionOf(offer) === "used";

const byCondition = <T extends Contender>(
  offers: readonly Weighed<T>[],
): Record<ConditionFilter, readonly Weighed<T>[]> => ({
  all: offers,
  new: offers.filter(({ contender }) => !isUsed(contender)),
  used: offers.filter(({ contender }) => isUsed(contender)),
});

function cheapestOf<T extends Contender>(
  offers: readonly Weighed<T>[],
): Weighed<T> | undefined {
  return offers.reduce<Weighed<T> | undefined>(
    (best, next) =>
      best === undefined || next.contender.value < best.contender.value
        ? next
        : best,
    undefined,
  );
}

/** Why a dearer one is recommended although nothing else speaks for it. */
const NEW_FOR_USED: Note = { text: "Neu statt gebraucht", tone: "good" };
const NOTHING_KNOWN: Note = {
  text: "Keine Bewertungen bekannt",
  tone: "neutral",
};

/** An advertisement is shown as it was found, and nobody looks again. */
const MAY_BE_GONE: Note = {
  text: "Kann schon verkauft sein",
  tone: "neutral",
};

/** Fewer ratings than this do not make anything the best rated. */
const ENOUGH_RATINGS = 10;

/** Of several with the same stars the one placed best. */
function bestRatedOf<T extends Contender>(
  offers: readonly Weighed<T>[],
): Weighed<T> | undefined {
  const stars = ({ contender: { offer } }: Weighed<T>) =>
    (offer.reviews ?? 0) >= ENOUGH_RATINGS ? (offer.rating ?? 0) : 0;
  return offers.reduce<Weighed<T> | undefined>(
    (best, next) =>
      stars(next) > (best === undefined ? 0 : stars(best)) ? next : best,
    undefined,
  );
}

// ---------------------------------------------------------------------------
// Variants
// ---------------------------------------------------------------------------

/** More than this is a list of its own. */
const MOST_VARIANTS = 12;

/**
 * What the offers of a kind of product can be told apart by at a glance: the
 * variants its description names, or else the brands. The cheapest first, and
 * none at all where there is nothing to choose between.
 */
function variantsAmong(
  spec: Standing["spec"],
  offers: readonly Weighed<Listed>[],
): Map<string, Weighed<Listed>[]> {
  if (spec.type === "concrete") return new Map();

  const waysToTell: ((of: Listed) => string | null | undefined)[] = [
    ({ offer }) =>
      titlesOf(offer)
        .map((title) => variantIn(spec, title))
        .find((variant) => variant !== null),
    ({ offer, reading }) =>
      spec.brandAllowlist.find((name) =>
        titlesOf(offer).some((title) => containsName(title, name)),
      ) ?? reading?.brand,
  ];
  for (const nameOf of waysToTell) {
    const found = new Map<string, { name: string; of: Weighed<Listed>[] }>();
    for (const entry of [...offers].sort(
      (a, b) => a.contender.value - b.contender.value,
    )) {
      const name = nameOf(entry.contender);
      if (name == null) continue;
      const known = found.get(name.toLowerCase());
      if (known === undefined) {
        found.set(name.toLowerCase(), { name, of: [entry] });
      } else known.of.push(entry);
    }
    if (found.size > 1) {
      return new Map(
        [...found.values()]
          .slice(0, MOST_VARIANTS)
          .map(({ name, of }) => [name, of] as const),
      );
    }
  }
  return new Map();
}

// ---------------------------------------------------------------------------
// Everything
// ---------------------------------------------------------------------------

export function buildMarket(
  { product, spec }: Pick<Standing, "product" | "spec">,
  rows: readonly FoundOffer[],
  known: ReadonlyMap<string, KnownModel>,
  asked: OfferFilter = EVERY_OFFER,
  now = new Date(),
): MarketView {
  const { currency } = product;
  const target = spec.priceThreshold;
  const current = rows.filter((row) => row.isCurrent);
  const having = (...verdicts: Verdict[]) =>
    current.filter((row) => verdicts.includes(row.verdict));
  const newest = Math.max(...current.map(({ lastSeen }) => lastSeen.getTime()));

  /** An amount on the target's basis, like everything that is compared. */
  const comparable = (amount: number): PriceView =>
    makePriceView({
      amount,
      quantity: spec.quantity,
      basis: target?.scope ?? "total",
      currency,
    });

  const present = ({
    contender: { row, offer, reading, value, bundleCount },
    notes,
  }: Weighed<Listed>): OfferView => {
    const paid = totalPriceOf(offer) ?? value;
    return {
      id: row.id,
      title: titlesOf(offer)[0],
      variant: reading?.variant ?? null,
      merchant: offer.merchant ?? NO_MERCHANT,
      price: makePaidPriceView(paid, bundleCount, spec.quantity, currency),
      comparable: value === paid ? null : comparable(value),
      shipping: describeShipping(offer.shipping, currency),
      condition: conditionOf(offer),
      targetReached: target !== undefined && value <= target.amount,
      url: offer.url,
      shopUrl: offer.shopUrl,
      staleSince:
        row.lastSeen.getTime() < newest ? formatWhen(row.lastSeen, now) : null,
      notes,
    };
  };

  const contenders = having("match").flatMap((row): Listed[] => {
    const bundleCount = row.bundleCount ?? 1;
    const contender = contenderOf(
      spec,
      row.offer,
      validReading(spec, row),
      bundleCount,
    );
    return contender === null ? [] : [{ ...contender, row, bundleCount }];
  });

  const usual = usualPriceAmong(spec, rows, now);
  /** What a price far below all the others has to be seen with. */
  const striking = ({
    row,
    offer,
    value,
  }: Pick<Listed, "row" | "offer" | "value">): Note[] => {
    const normal = strikinglyBelow(value, usual(offer, row.modelKey));
    return normal === null
      ? []
      : [
          {
            text: `Auffallend günstig, üblich sind etwa ${formatPriceWithUnit(comparable(Math.round(normal)))}`,
            tone: "bad",
          },
        ];
  };

  // Before the filter: what a model is worth does not depend on which of its
  // offers somebody is looking at.
  const weighed = weigh(
    spec,
    contenders,
    new Map(
      [...known].flatMap(([key, { details }]) =>
        details?.digest?.verdict == null
          ? []
          : [[key, details.digest.verdict] as const],
      ),
    ),
  ).map((entry) => ({
    ...entry,
    notes: [...striking(entry.contender), ...entry.notes],
  }));
  const { new: notUsed, used } = byCondition(weighed);

  const nameOf = ({ model, offer }: Contender) =>
    spec.type === "concrete" ? spec.title : (model?.name ?? offer.rawTitle);

  // What is shown ----------------------------------------------------------
  const variants = variantsAmong(spec, weighed);
  const ofVariant = variants.get(asked.variant ?? "");
  const filter: OfferFilter = {
    condition: asked.condition,
    variant: ofVariant === undefined ? null : asked.variant,
  };
  const chosen = byCondition(ofVariant ?? weighed);

  // Models -----------------------------------------------------------------
  const groups = new Map<unknown, Weighed<Listed>[]>();
  for (const entry of chosen[filter.condition]) {
    const key =
      spec.type === "concrete"
        ? THE_PRODUCT
        : (entry.contender.model?.key ?? entry);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  const models = [...groups].map(([key, entries]): ModelView => {
    const cheapest = (wanted: boolean) => {
      const found = cheapestOf(
        entries.filter(({ contender }) => isUsed(contender) === wanted),
      );
      return found === undefined ? null : comparable(found.contender.value);
    };
    return {
      key: typeof key === "string" ? key : null,
      name: entries.map(({ contender }) => nameOf(contender))[0] ?? "",
      quality: entries[0]?.quality ?? [],
      offers: entries.map(present),
      cheapestNew: cheapest(false),
      cheapestUsed: cheapest(true),
    };
  });

  // Recommendation ---------------------------------------------------------
  const cheapest = cheapestOf(weighed);
  const usually =
    spec.type === "category" || cheapest === undefined
      ? null
      : usual(cheapest.contender.offer, cheapest.contender.row.modelKey);
  const recommended: Recommendation[] = [];
  const shown: Weighed<Listed>[] = [];
  const recommend = (
    label: string,
    entry: Weighed<Listed> | undefined,
    why: readonly Note[] = [],
  ) => {
    if (
      entry === undefined ||
      recommended.some(({ offer }) => offer.id === entry.contender.row.id)
    ) {
      return;
    }
    const more = entry.contender.value - (cheapest?.contender.value ?? 0);
    const known = [...why, ...entry.quality, ...entry.notes];
    shown.push(entry);
    recommended.push({
      label,
      model: nameOf(entry.contender),
      offer: present(entry),
      reasons: known.length > 0 ? known : [NOTHING_KNOWN],
      surcharge:
        more < 0.005
          ? null
          : `Aufpreis zum günstigsten: ${formatPriceWithUnit(comparable(more))}`,
    });
  };
  const [best] = weighed;
  if (spec.quality.priority !== "price") {
    const newForUsed =
      best !== undefined &&
      cheapest !== undefined &&
      isUsed(cheapest.contender) &&
      !isUsed(best.contender);
    recommend("Empfehlung", best, newForUsed ? [NEW_FOR_USED] : []);
  }
  recommend("Am günstigsten", cheapest);

  // Whoever does not want the one kind should not have to look for the other.
  const [first] = shown;
  if (first !== undefined) {
    if (isUsed(first.contender)) recommend("Lieber neu", notUsed[0]);
    else recommend("Lieber gebraucht", used[0]);
  }

  // Advertisements ---------------------------------------------------------
  const advertised = having("listed")
    .map((row) => ({ row, offer: row.offer, value: valueOf(row, spec) }))
    .sort(
      (a, b) =>
        (a.value ?? Infinity) - (b.value ?? Infinity) ||
        (b.offer.postedOn ?? "").localeCompare(a.offer.postedOn ?? ""),
    );
  const asking = ({ offer, bundleCount }: FoundOffer): PriceView | null => {
    const price = totalPriceOf(offer);
    return price === null
      ? null
      : makePaidPriceView(price, bundleCount, spec.quantity, currency);
  };

  const ads = advertised.map(({ row, offer, value }): AdView => ({
    id: row.id,
    title: offer.rawTitle,
    price: asking(row),
    isFrom: offer.severalPrices,
    negotiable: offer.negotiable,
    targetReached:
      target !== undefined && value !== null && value <= target.amount,
    origin: [offer.merchant ?? NO_MERCHANT, ...describeAd(offer, now)].join(
      " · ",
    ),
    // That one stands beside the price.
    doubt: row.rule === "unresolved-unit" ? null : row.reason,
    notes: value === null ? [] : striking({ row, offer, value }),
    url: offer.url,
  }));

  // Of one model every offer is rated alike.
  const bestRated = bestRatedOf(weighed);
  const ratedModel = bestRated?.contender.model;
  if (
    spec.type === "category" &&
    !shown.some(
      ({ contender: { model } }) =>
        model != null && model.key === ratedModel?.key,
    )
  ) {
    recommend("Am besten bewertet", bestRated);
  }

  // Worth a look where no shop is as cheap. Only one that is certainly meant.
  const bargain = advertised.find(({ row }) => row.rule === null);
  const askingPrice = bargain === undefined ? null : asking(bargain.row);
  if (
    bargain !== undefined &&
    bargain.value !== null &&
    askingPrice !== null &&
    bargain.value < (cheapest?.contender.value ?? Infinity)
  ) {
    const { row, offer, value } = bargain;
    recommended.push({
      label: "Günstigste Anzeige",
      model: offer.rawTitle,
      offer: {
        id: row.id,
        title: offer.rawTitle,
        variant: null,
        merchant: offer.merchant ?? NO_MERCHANT,
        price: askingPrice,
        comparable: value === totalPriceOf(offer) ? null : comparable(value),
        shipping: [
          ...(offer.negotiable ? ["VB"] : []),
          ...describeAd(offer, now),
        ].join(" · "),
        condition: conditionOf(offer),
        targetReached: target !== undefined && value <= target.amount,
        url: offer.url,
        shopUrl: null,
        staleSince: null,
        notes: [],
      },
      reasons: [...striking({ row, offer, value }), MAY_BE_GONE],
      surcharge: null,
    });
  }

  return {
    recommended,
    priority: spec.quality.priority,
    priorityMeaning: PRIORITY_MEANING[spec.quality.priority],
    usual: usually === null ? null : comparable(Math.round(usually)),
    models,
    variants: [...variants].map(([name, entries]): VariantView => {
      const first = cheapestOf(byCondition(entries)[filter.condition]);
      return {
        name,
        from: first === undefined ? null : comparable(first.contender.value),
      };
    }),
    counts: {
      all: chosen.all.length,
      new: chosen.new.length,
      used: chosen.used.length,
    },
    filter,
    ads,
    sortedOut: groupSortedOut(
      // Those of an excluded model are taken back all at once.
      having("rejected", "excluded").filter(({ rule }) => rule !== "model"),
      spec.quantity,
      currency,
    ),
    excludedModels: [...known.values()].flatMap(({ key, name, excluded }) =>
      excluded ? { key, name } : [],
    ),
    searched: rows.length > 0,
  };
}

export function loadMarket(
  db: DbExecutor,
  standing: Pick<Standing, "product" | "spec">,
  filter?: OfferFilter,
  now?: Date,
): MarketView {
  const { id } = standing.product;
  return buildMarket(
    standing,
    selectOffers(db, id),
    selectModels(db, id),
    filter,
    now,
  );
}
