/**
 * What a message says.
 *
 * It is read on a lock screen, by somebody who has to know from it whether to
 * get up: what it is, what it costs, what that is measured against. Everything
 * else is one tap away.
 */
import type { PricePointRow } from "@/db/schema";
import { conditionOf } from "@/lib/match/attributes";
import type { Notification } from "@/lib/notify/ntfy";
import {
  describeShipping,
  formatAmount,
  formatPriceWithUnit,
  makePriceView,
} from "@/lib/price/format";
import { asMinorUnits, fromMinorUnits } from "@/lib/price/money";
import type { RawOffer } from "@/lib/search/offer";
import type { ProductSpec } from "@/lib/spec";
import { countOf, shorten } from "@/lib/ui/text";

import type { OwedAlert } from "./decide";
import type { AlertKind } from "./kinds";

/** An offer as far as a message names it. */
export interface NamedOffer {
  offer: Pick<
    RawOffer,
    "rawTitle" | "price" | "merchant" | "url" | "secondHand" | "place"
  >;
  /** On the target's basis. Null where it names none, or several. */
  value: number | null;
  /** What such a one usually costs, where this is strikingly cheaper. */
  usually: number | null;
}

export interface AlertSubject {
  product: { id: number; title: string; currency: string };
  spec: ProductSpec;
  owed: OwedAlert<PricePointRow>;
  /** The same about the offer in front as `NamedOffer` says of the others. */
  usually: number | null;
  /** What else is new, without the offer in front. In the order to name it. */
  news: readonly NamedOffer[];
  /** Where this application can be reached, if the user has said so. */
  appAddress: string | null;
}

const LOOKS: Record<
  AlertKind,
  { title: string; tag: string; priority: number }
> = {
  target: { title: "Preisalarm", tag: "tada", priority: 4 },
  fall: {
    title: "Preissturz",
    tag: "chart_with_downwards_trend",
    priority: 4,
  },
  low: { title: "Tiefstpreis", tag: "star", priority: 3 },
  "new-offers": { title: "Neu gefunden", tag: "new", priority: 3 },
};

/** Named one by one. The rest is counted. */
const NAMED = 4;

/** Room for about two lines on a phone. */
const TITLE_LENGTH = 80;

/** From how many percent below the usual price on that is worth a line. */
const WORTH_SAYING = 5;

export function composeAlert({
  product,
  spec,
  owed,
  usually,
  news,
  appAddress,
}: AlertSubject): Notification {
  const { kind, best } = owed;
  const { currency } = product;
  const { title, tag, priority } = LOOKS[kind];

  const price = (amount: number) =>
    formatPriceWithUnit(
      makePriceView({
        amount,
        quantity: spec.quantity,
        basis: owed.threshold?.scope ?? "total",
        currency,
      }),
    );

  /** One line of several. A kind of product has to say which one it is. */
  const named = ({ offer, value, usually: normal }: NamedOffer): string => {
    const what = shorten(offer.rawTitle, TITLE_LENGTH);
    const where = offer.merchant === null ? "" : ` bei ${offer.merchant}`;
    if (value === null) {
      return offer.price === null
        ? `Anzeige ohne Preis: ${what}${offer.place === null ? "" : `, ${offer.place}`}`
        : `${what}: ab ${formatAmount(offer.price, currency)}${where}`;
    }
    const used = conditionOf(offer) === "used" ? ", gebraucht" : "";
    const cheap = normal === null ? "" : ", auffallend günstig";
    const at = `${price(value)}${where}${used}${cheap}`;
    return spec.type === "category" ? `${what}: ${at}` : at;
  };

  const further = news.slice(0, NAMED).map(named);
  if (news.length > NAMED) further.push(`und ${news.length - NAMED} weitere`);

  const lines =
    kind === "new-offers" || best === null
      ? further
      : [
          ...linesAbout(best.point, price(best.value), spec, currency),
          ...(usually === null
            ? []
            : [
                `Auffallend günstig, üblich sind etwa ${price(Math.round(usually))}. Sieh genau hin.`,
              ]),
          ...comparisons(owed, price),
          ...(further.length === 0 ? [] : ["Außerdem neu:", ...further]),
        ];

  const page =
    appAddress === null ? null : `${appAddress}/produkte/${product.id}`;
  const only = news.length === 1 ? news[0]?.offer.url : null;
  const click =
    kind === "new-offers"
      ? (only ?? page ?? news[0]?.offer.url ?? null)
      : (best?.point.url ?? page);

  return {
    title: `${title}: ${product.title}`,
    message: lines.join("\n"),
    priority,
    tags: [tag],
    ...(click === null ? {} : { click }),
    ...(page === null || page === click
      ? {}
      : { button: { label: "Im Preiswächter ansehen", url: page } }),
  };
}

/** The offer itself. */
function linesAbout(
  point: PricePointRow,
  price: string,
  spec: ProductSpec,
  currency: string,
): string[] {
  const where = point.source === null ? "" : ` bei ${point.source}`;
  const lines = [`${price}${where}`];

  if (spec.type === "category" && point.rawTitle !== null) {
    lines.push(shorten(point.rawTitle, TITLE_LENGTH));
  }
  // The shop shows its own amount and not the one for the wanted quantity.
  if (point.bundleCount !== spec.quantity) {
    const asked = fromMinorUnits(asMinorUnits(point.price));
    lines.push(
      `Im Angebot: ${countOf(point.bundleCount ?? 1, "Stück", "Stück")} für ${formatAmount(asked, currency)}`,
    );
  }
  const shipping =
    point.shipping === null
      ? null
      : fromMinorUnits(asMinorUnits(point.shipping));
  lines.push(
    [
      ...(conditionOf(point) === "used" ? ["Gebraucht"] : []),
      describeShipping(shipping, currency),
    ].join(", "),
  );
  return lines;
}

/** What the price is measured against, the reason for the message first. */
function comparisons(
  { kind, best, threshold, usual, lowestBefore }: OwedAlert,
  price: (amount: number) => string,
): string[] {
  const target = threshold === null ? null : `Ziel: ${price(threshold.amount)}`;
  const before =
    lowestBefore === null
      ? null
      : `Bisher am günstigsten: ${price(lowestBefore)}`;
  const percent =
    usual === null || best === null
      ? 0
      : Math.round(100 * (1 - best.value / usual));
  const fall =
    usual === null || percent < WORTH_SAYING
      ? null
      : `Sonst um ${price(usual)}, jetzt ${percent} % weniger`;

  const order: Record<AlertKind, (string | null)[]> = {
    target: [target, fall, before],
    fall: [fall, before, target],
    low: [before, fall, target],
    "new-offers": [],
  };
  return order[kind].filter((line) => line !== null);
}
