import type { AppDatabase } from "../../src/db";
import { createProduct } from "../../src/db/mutations";
import { recordSightings, selectOffers } from "../../src/db/offers";
import {
  readingBasis,
  type OfferReading,
} from "../../src/lib/assistant/reading";
import { settle, type Settlement } from "../../src/lib/pipeline/settle";
import { readStanding } from "../../src/lib/pipeline/situation";
import { anOffer, type RawOffer } from "../../src/lib/search/offer";
import type { ProductSpec } from "../../src/lib/spec";

/** The id of a product that was just created. */
export function track(db: AppDatabase, spec: ProductSpec): number {
  const created = createProduct(db, spec);
  if (!created.ok) throw new Error(created.message);
  return created.productId;
}

/** An offer in euros with an address of its own. */
export function euroOffer(
  rawTitle: string,
  price: number | null,
  facts: Partial<RawOffer> = {},
): RawOffer {
  const slug = rawTitle.toLowerCase().replace(/[^a-z\d]+/g, "-");
  return anOffer({
    rawTitle,
    price,
    currency: "EUR",
    merchant: "Beispielshop",
    url: `https://shop.example/${slug}`,
    ...facts,
  });
}

/** What the assistant says about a title. */
export function aReading(facts: Partial<OfferReading> = {}): OfferReading {
  return {
    fits: "yes",
    reason: "",
    brand: null,
    tier: null,
    model: null,
    variant: null,
    ...facts,
  };
}

/**
 * Leaves behind what a search does that brought exactly these offers. One that
 * comes with a reading was read by the assistant.
 */
export function find(
  db: AppDatabase,
  productId: number,
  offers: readonly (RawOffer | [RawOffer, OfferReading])[],
  at = new Date(),
): Settlement {
  return db.transaction((tx) => {
    const standing = readStanding(tx, productId);
    if (standing === null) throw new Error(`no product ${productId}`);
    recordSightings(
      tx,
      productId,
      offers.map((entry) => {
        const [offer, reading] = Array.isArray(entry) ? entry : [entry, null];
        return {
          offer,
          reading,
          readFor: reading === null ? null : readingBasis(standing.spec, offer),
        };
      }),
      at,
    );
    return settle(tx, standing, at);
  });
}

/** The offer with this title, as it is on record. */
export function onRecord(db: AppDatabase, productId: number, title: string) {
  const row = selectOffers(db, productId).find(
    ({ offer }) => offer.rawTitle === title,
  );
  if (row === undefined) throw new Error(`no offer „${title}“`);
  return row;
}
