/**
 * An offer as it was found, whichever search brought it.
 *
 * Everything after the search works on this shape, and it is stored as it is:
 * a changed rule has to be applied to what was found yesterday, without asking
 * again. What a search does not say stays null. It is never filled in.
 */
import { z } from "zod";

import { offerKey } from "@/lib/offer-key";

/**
 * - `shopping`     Google Shopping, one offer per shop and product
 * - `stores`       a product's page at Google, with shipping and direct links
 * - `ebay`         eBay itself, with condition, seller and shipping
 * - `classifieds`  advertisements on Kleinanzeigen, found through Google
 */
export const OFFER_ORIGINS = [
  "shopping",
  "stores",
  "ebay",
  "classifieds",
] as const;

export type OfferOrigin = (typeof OFFER_ORIGINS)[number];

/** Whoever sells it, where the search says more than a name. */
const sellerSchema = z.object({
  /** Stars out of five. */
  stars: z.number().nullable().default(null),
  /** Share of good ratings, in percent. */
  positive: z.number().nullable().default(null),
  /** How many people rated the seller. */
  ratings: z.number().nullable().default(null),
  commercial: z.boolean().nullable().default(null),
});

export type Seller = z.output<typeof sellerSchema>;

const factSchema = z.object({ name: z.string(), value: z.string() });

/** „Videospeicher: 12 GB“ */
export type Fact = z.output<typeof factSchema>;

/**
 * What the page behind an offer says. A title leaves out what stands two lines
 * below it, and the one a search engine shows is shortened.
 */
const offerPageSchema = z.object({
  /** How the shop words its own title. */
  title: z.string().nullable().default(null),
  /** Where there is a choice, the value names all of it: „8 GB, 12 GB“. */
  facts: z.array(factSchema).default([]),
  /** The description, as far as it is worth reading. */
  text: z.string().nullable().default(null),
  /**
   * How other shops call what they sell on the same page. Google files several
   * editions together, and then the page says nothing certain about any one.
   */
  others: z.array(z.string()).default([]),
});

export type OfferPage = z.output<typeof offerPageSchema>;

/** Somebody has looked there and found nothing. It need not be opened again. */
export const NOTHING_THERE: OfferPage = offerPageSchema.parse({});

export const rawOfferSchema = z.object({
  origin: z.enum(OFFER_ORIGINS).default("shopping"),
  /** Exactly what the merchant published. */
  rawTitle: z.string(),
  /**
   * What the shop asks for the goods, in its own currency. `null` — never `0`
   * — when no price could be read: a `0` would sail through every comparison
   * in the system.
   */
  price: z.number().nullable().default(null),
  /** On top of that. 0 is free of charge, null is not stated. */
  shipping: z.number().nullable().default(null),
  /** ISO 4217 code, or null when the listing does not make it clear. */
  currency: z.string().nullable().default(null),
  merchant: z.string().nullable().default(null),
  /** Always http(s) — it is rendered as a link and sent in notifications. */
  url: z.string().nullable().default(null),
  /** Where the shop itself sells it, if `url` is a page of the search engine. */
  shopUrl: z.string().nullable().default(null),
  thumbnail: z.string().nullable().default(null),
  /** Marked as used or refurbished by the search. `false` proves nothing. */
  secondHand: z.boolean().default(false),
  /** `price` is one month's payment, not what the item costs. */
  monthlyRate: z.boolean().default(false),
  /** Several articles at several prices behind one title. */
  severalPrices: z.boolean().default(false),
  /** Stars out of five for the product, and how many people gave them. */
  rating: z.number().nullable().default(null),
  reviews: z.number().nullable().default(null),
  /** Opens the product's page at Google. */
  pageToken: z.string().nullable().default(null),
  /**
   * The product it belongs to, where that page lists it. Every shop words its
   * title differently, and there they have been filed together.
   */
  product: z.string().nullable().default(null),
  seller: sellerSchema.nullable().default(null),
  /** Where an advertisement comes from, and the day it was put up. */
  place: z.string().nullable().default(null),
  postedOn: z.string().nullable().default(null),
  /** „VB“: what an advertisement asks is where the talking starts. */
  negotiable: z.boolean().default(false),
  /** Whether it has to be fetched. Null where the advertisement leaves it open. */
  pickupOnly: z.boolean().nullable().default(null),
  /** What its page says, once somebody has looked there. */
  page: offerPageSchema.nullable().default(null),
});

export type RawOffer = z.output<typeof rawOfferSchema>;

/** An offer of which only this much is known. */
export function anOffer(
  facts: Pick<RawOffer, "rawTitle"> & Partial<RawOffer>,
): RawOffer {
  return { ...EMPTY, ...facts };
}

const EMPTY = rawOfferSchema.parse({ rawTitle: "" });

/** An offer's wording, and what is known from its page where there is any. */
export type Worded = Pick<RawOffer, "rawTitle"> &
  Partial<Pick<RawOffer, "page">>;

/**
 * How an offer is worded, the shop's own title first.
 *
 * Both count. The shop's says more, and the one it was found by is the only one
 * for every offer nobody has looked up.
 */
export function titlesOf({ rawTitle, page }: Worded): [string, ...string[]] {
  const own = page?.title ?? rawTitle;
  return own === rawTitle ? [rawTitle] : [own, rawTitle];
}

/** What has to be paid, as far as it is known. */
export function totalPriceOf(
  offer: Pick<RawOffer, "price" | "shipping">,
): number | null {
  return offer.price === null ? null : offer.price + (offer.shipping ?? 0);
}

/**
 * What tells one offer from another, from one run to the next.
 *
 * The merchant is always part of it. The address alone names a product page,
 * and two merchants selling the same thing share one: the second, possibly
 * cheaper, would be dropped as a repeat of the first.
 *
 * Without an address the title stands in.
 */
export function listingKey(
  offer: Pick<RawOffer, "merchant" | "url" | "rawTitle">,
): string {
  const listing = offer.url === null ? offer.rawTitle : offerKey(offer.url);
  return `${offer.merchant ?? ""}|${listing}`;
}

/**
 * The address as a browser would open it, or null when it is not a web address.
 *
 * Google's are delivered with the spaces of the search still in them. A browser
 * puts up with that, a notification on a phone need not.
 */
export function webAddress(url: string | null | undefined): string | null {
  const address = url == null ? null : URL.parse(url);
  return address?.protocol === "https:" || address?.protocol === "http:"
    ? address.href
    : null;
}

/** Marks put on a link to see who followed it. Another one every time. */
const TRACKING = /^(?:srsltid|gclid|utm_\w+)$/i;

/** A shop's own address without them, so it is the same tomorrow. */
export function shopAddress(url: string | null | undefined): string | null {
  const address = URL.parse(webAddress(url) ?? "");
  if (address === null) return null;
  for (const name of [...address.searchParams.keys()]) {
    if (TRACKING.test(name)) address.searchParams.delete(name);
  }
  return address.href;
}
