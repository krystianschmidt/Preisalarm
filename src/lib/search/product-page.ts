/**
 * A product's own page at Google: every shop with shipping and a direct link,
 * how the stars are spread, what buyers wrote, and videos.
 *
 * One search opens it, with the token that comes with an offer. The shape was
 * read off one real answer, see docs/findings/weitere-quellen.md.
 */
import { z } from "zod";

import { anOffer, shopAddress, webAddress, type RawOffer } from "./offer";
import {
  askSerpApi,
  readAnswer,
  readCurrency,
  type SearchDeps,
} from "./serpapi";

const storeSchema = z.looseObject({
  name: z.string(),
  title: z.string().nullish(),
  link: z.string().nullish(),
  price: z.string().nullish(),
  extracted_price: z.number().nullish(),
  /** „Kostenlos“ or „+ 4,95 €“. */
  shipping: z.string().nullish(),
  shipping_extracted: z.number().nullish(),
  /** How the shop is rated, not the product. */
  rating: z.number().nullish(),
  reviews: z.number().nullish(),
});

const pageSchema = z.looseObject({
  title: z.string(),
  brand: z.string().nullish(),
  rating: z.number().nullish(),
  reviews: z.number().nullish(),
  stores: z.array(storeSchema).nullish(),
  ratings: z
    .array(z.looseObject({ stars: z.number(), amount: z.number() }))
    .nullish(),
  user_reviews: z
    .array(
      z.looseObject({
        title: z.string().nullish(),
        text: z.string().nullish(),
        source: z.string().nullish(),
        rating: z.number().nullish(),
        date: z.string().nullish(),
      }),
    )
    .nullish(),
  videos: z
    .array(
      z.looseObject({
        title: z.string(),
        link: z.string().nullish(),
        channel: z.string().nullish(),
        source: z.string().nullish(),
        duration: z.string().nullish(),
      }),
    )
    .nullish(),
});

export interface ProductPage {
  title: string;
  brand: string | null;
  rating: number | null;
  reviews: number | null;
  /** How many people gave how many stars. */
  spread: { stars: number; count: number }[];
  /** What buyers wrote. The name under it stays out. */
  opinions: {
    title: string | null;
    text: string;
    stars: number | null;
    source: string | null;
  }[];
  videos: { title: string; url: string; by: string | null }[];
  stores: RawOffer[];
}

export function productPageQuestion(token: string): Record<string, string> {
  return {
    engine: "google_immersive_product",
    page_token: token,
    more_stores: "1",
  };
}

function toOffer(
  store: z.infer<typeof storeSchema>,
  page: z.infer<typeof pageSchema>,
): RawOffer {
  return anOffer({
    origin: "stores",
    rawTitle: store.title ?? page.title,
    price: store.extracted_price ?? null,
    shipping:
      store.shipping_extracted ??
      (/^(?:kostenlos|gratis)/i.test(store.shipping?.trim() ?? "") ? 0 : null),
    currency: readCurrency(store.price ?? ""),
    merchant: store.name,
    url: shopAddress(store.link),
    rating: page.rating ?? null,
    reviews: page.reviews ?? null,
    seller: {
      stars: store.rating ?? null,
      // „0“ stands beside a rating nobody counted.
      ratings: store.reviews || null,
      positive: null,
      commercial: true,
    },
  });
}

export function readProductPage(answer: unknown): ProductPage | null {
  const page = readAnswer(answer, "product_results", pageSchema);
  if (page === null) return null;

  return {
    title: page.title,
    brand: page.brand ?? null,
    rating: page.rating ?? null,
    reviews: page.reviews ?? null,
    spread: (page.ratings ?? []).map(({ stars, amount }) => ({
      stars,
      count: amount,
    })),
    opinions: (page.user_reviews ?? []).flatMap(
      ({ title, text, rating, source }) =>
        text
          ? {
              title: title ?? null,
              text,
              stars: rating ?? null,
              source: source ?? null,
            }
          : [],
    ),
    videos: (page.videos ?? []).flatMap(({ title, link, channel, source }) => {
      const url = webAddress(link);
      return url === null ? [] : { title, url, by: channel ?? source ?? null };
    }),
    stores: (page.stores ?? []).map((store) => toOffer(store, page)),
  };
}

/** Opens a product's page. **Spends quota.** */
export async function fetchProductPage(
  token: string,
  deps: SearchDeps = {},
): Promise<ProductPage | null> {
  return readProductPage(await askSerpApi(productPageQuestion(token), deps));
}
