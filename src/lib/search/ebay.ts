/**
 * What is for sale on eBay, and what a single listing says, through SerpApi.
 *
 * Google Shopping shows some of it, without shipping, without the seller and
 * hardly any of the private ones. The shape was read off one real answer, see
 * docs/findings/weitere-quellen.md.
 */
import { z } from "zod";

import type { ProductSpec } from "@/lib/spec";

import { anOffer, type OfferPage, type RawOffer } from "./offer";
import { aFact, aText } from "./product-page";
import {
  askSerpApi,
  readAnswer,
  readCurrency,
  type SearchDeps,
} from "./serpapi";

const amountSchema = z.looseObject({
  raw: z.string().nullish(),
  extracted: z.number().nullish(),
});

const resultSchema = z.looseObject({
  title: z.string(),
  /** „Privat“ or „Gewerblich“. */
  subtitle: z.string().nullish(),
  link: z.string().nullish(),
  product_id: z.string().nullish(),
  /** „Gebraucht“, „Brandneu“, „Generalüberholt“. */
  condition: z.string().nullish(),
  /** One amount, or the two ends of a range. */
  price: z
    .looseObject({
      ...amountSchema.shape,
      from: amountSchema.nullish(),
      to: amountSchema.nullish(),
    })
    .nullish(),
  /** „Gratis Lieferung“, an amount, or nothing where it has to be fetched. */
  shipping: z.union([z.string(), amountSchema]).nullish(),
  buying_format: z.string().nullish(),
  thumbnail: z.string().nullish(),
  seller: z
    .looseObject({
      username: z.string().nullish(),
      reviews: z.number().nullish(),
      positive_feedback_in_percentage: z.number().nullish(),
    })
    .nullish(),
});

/**
 * eBay's numbers for the condition. What is sold for parts (7000) is in none
 * of them.
 */
const REFURBISHED = ["2000", "2010", "2020", "2030", "2500"];
const CONDITIONS: Record<ProductSpec["condition"], string[]> = {
  new: ["1000"],
  used: [...REFURBISHED, "3000"],
  any: ["1000", ...REFURBISHED, "3000"],
};

export interface EbayQuestion {
  query: string;
  condition: ProductSpec["condition"];
}

export function ebayQuestion({
  query,
  condition,
}: EbayQuestion): Record<string, string> {
  return {
    engine: "ebay",
    ebay_domain: "ebay.de",
    _nkw: query,
    LH_ItemCondition: CONDITIONS[condition].join("|"),
    // The current bid of an auction is no price anybody can buy at.
    buying_format: "BIN",
    _ipg: "60",
  };
}

const AT_ONCE = ["buy_it_now", "accepts_offers"];

function readShipping(
  shipping: z.infer<typeof resultSchema>["shipping"],
): number | null {
  if (shipping == null) return null;
  if (typeof shipping !== "string") return shipping.extracted ?? null;
  return /^(?:gratis|kostenlos)/i.test(shipping.trim()) ? 0 : null;
}

function toOffer(result: z.infer<typeof resultSchema>): RawOffer {
  const { price, seller, condition, product_id } = result;
  const amount = price?.from ?? price;

  return anOffer({
    origin: "ebay",
    rawTitle: result.title,
    price: amount?.extracted ?? null,
    severalPrices: price?.from != null,
    shipping: readShipping(result.shipping),
    currency: readCurrency(amount?.raw ?? ""),
    merchant: seller?.username ? `eBay - ${seller.username}` : "eBay",
    // The link carries the search it was found with, and changes with it.
    url:
      product_id == null
        ? null
        : `https://www.ebay.de/itm/${encodeURIComponent(product_id)}`,
    thumbnail: result.thumbnail ?? null,
    secondHand: condition != null && !/^(?:brand)?neu/i.test(condition.trim()),
    seller: {
      stars: null,
      positive: seller?.positive_feedback_in_percentage ?? null,
      ratings: seller?.reviews ?? null,
      commercial:
        result.subtitle === "Gewerblich"
          ? true
          : result.subtitle === "Privat"
            ? false
            : null,
    },
  });
}

/** Every offer in an answer from eBay that can be bought right away. */
export function readEbayAnswer(answer: unknown): RawOffer[] {
  const results = readAnswer(answer, "organic_results", z.array(resultSchema));
  return (results ?? [])
    .filter(
      ({ buying_format }) =>
        buying_format == null || AT_ONCE.includes(buying_format),
    )
    .map(toOffer);
}

/** Searches eBay. **Spends quota.** */
export async function searchEbay(
  question: EbayQuestion,
  deps: SearchDeps = {},
): Promise<RawOffer[]> {
  return readEbayAnswer(await askSerpApi(ebayQuestion(question), deps));
}

// ---------------------------------------------------------------------------
// A listing's own page
// ---------------------------------------------------------------------------

/** „Artikelmerkmale“, as the seller filled them in. */
const fieldSchema = z.looseObject({
  type: z.string().nullish(),
  title: z.string(),
  value: z.string().nullish(),
});

const itemSchema = z.looseObject({
  title: z.string(),
  short_description: z.string().nullish(),
  specifications: z
    .looseObject({
      groups: z
        .array(
          z.looseObject({
            sections: z
              .array(z.looseObject({ fields: z.array(fieldSchema).nullish() }))
              .nullish(),
          }),
        )
        .nullish(),
    })
    .nullish(),
});

/** The number in the address of a listing, or null. */
export function ebayItemOf(url: string | null): string | null {
  return url === null
    ? null
    : (/^https:\/\/www\.ebay\.de\/itm\/(\d+)$/.exec(url)?.[1] ?? null);
}

export function ebayItemQuestion(item: string): Record<string, string> {
  return { engine: "ebay_product", ebay_domain: "ebay.de", product_id: item };
}

/** Long words are delivered with the places where they may be broken. */
const plain = (text: string) => text.replace(/<[^<>]*>/g, "");

/** What a listing says beyond its title, or null where there is none. */
export function readEbayItem(answer: unknown): OfferPage | null {
  const item = readAnswer(answer, "product_results", itemSchema);
  if (item === null) return null;

  const title = plain(item.title);
  const description = plain(item.short_description ?? "");
  const fields = (item.specifications?.groups ?? [])
    .flatMap(({ sections }) => sections ?? [])
    .flatMap(({ fields }) => fields ?? []);
  return {
    title,
    facts: fields.flatMap(({ type, title: name, value }) =>
      value == null || value.trim() === ""
        ? []
        : // „Gebraucht: Artikel wurde bereits benutzt. Ein Artikel mit …“
          aFact(name, type === "condition" ? value.replace(/:.*/s, "") : value),
    ),
    text: description === title ? null : aText(description),
    others: [],
  };
}

/** Opens one listing. **Spends quota.** */
export async function fetchEbayItem(
  item: string,
  deps: SearchDeps = {},
): Promise<OfferPage | null> {
  return readEbayItem(await askSerpApi(ebayItemQuestion(item), deps));
}
