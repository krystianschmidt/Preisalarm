/**
 * The offers found for a product, and what the user has said about them.
 */
import { and, count, eq, inArray } from "drizzle-orm";

import { parseReading, type OfferReading } from "@/lib/assistant/reading";
import type { Answer } from "@/lib/match/decide";
import { offerKey } from "@/lib/offer-key";
import {
  listingKey,
  rawOfferSchema,
  type OfferOrigin,
  type RawOffer,
} from "@/lib/search/offer";

import type { DbExecutor } from "./index";
import { matches, offers, type OfferRow } from "./schema";

export interface FoundOffer extends Omit<
  OfferRow,
  "offerJson" | "readingJson"
> {
  offer: RawOffer;
  reading: OfferReading | null;
}

function parseOffer(json: string): RawOffer | null {
  try {
    return rawOfferSchema.safeParse(JSON.parse(json)).data ?? null;
  } catch {
    return null;
  }
}

/** Every offer on record for a product, whatever became of it. */
export function selectOffers(db: DbExecutor, productId: number): FoundOffer[] {
  return db
    .select()
    .from(offers)
    .where(eq(offers.productId, productId))
    .orderBy(offers.id)
    .all()
    .flatMap(({ offerJson, readingJson, ...row }) => {
      const offer = parseOffer(offerJson);
      // Written by a version that knew more. The next search replaces it.
      return offer === null
        ? []
        : [{ ...row, offer, reading: parseReading(readingJson) }];
    });
}

/** How many offers each product has that are shown and not measured. */
export function selectAdCounts(db: DbExecutor): Map<number, number> {
  const rows = db
    .select({ productId: offers.productId, ads: count() })
    .from(offers)
    .where(and(eq(offers.verdict, "listed"), eq(offers.isCurrent, true)))
    .groupBy(offers.productId)
    .all();

  return new Map(rows.map(({ productId, ads }) => [productId, ads]));
}

/** An offer as this run saw it, with whatever was read out of it. */
export interface Sighting {
  offer: RawOffer;
  reading: OfferReading | null;
  readFor: string | null;
}

/**
 * Puts what was found on record. What becomes of it is for `settle` to say, in
 * the same transaction.
 */
export function recordSightings(
  tx: DbExecutor,
  productId: number,
  sightings: readonly Sighting[],
  seenAt: Date,
): void {
  for (const { offer, reading, readFor } of sightings) {
    const latest = {
      offerJson: JSON.stringify(offer),
      readingJson: reading === null ? null : JSON.stringify(reading),
      readFor,
      lastSeen: seenAt,
      isCurrent: true,
    };
    tx.insert(offers)
      .values({
        ...latest,
        productId,
        key: listingKey(offer),
        firstSeen: seenAt,
        // Said before anybody can read it, see above.
        verdict: "listed",
      })
      .onConflictDoUpdate({
        target: [offers.productId, offers.key],
        set: latest,
      })
      .run();
  }
}

/**
 * Adds what was found out about offers since they were found: what the
 * assistant has read, and what stands on their pages.
 */
export function storeFindings(
  tx: DbExecutor,
  productId: number,
  sightings: readonly Sighting[],
): void {
  for (const { offer, reading, readFor } of sightings) {
    tx.update(offers)
      .set({
        offerJson: JSON.stringify(offer),
        ...(reading !== null && {
          readingJson: JSON.stringify(reading),
          readFor,
        }),
      })
      .where(
        and(eq(offers.productId, productId), eq(offers.key, listingKey(offer))),
      )
      .run();
  }
}

/** Takes what an answered search no longer brings off the current picture. */
export function retireUnseen(
  tx: DbExecutor,
  productId: number,
  origins: ReadonlySet<OfferOrigin>,
  seenAt: Date,
): void {
  const gone = selectOffers(tx, productId)
    .filter(
      (row) =>
        row.isCurrent &&
        origins.has(row.offer.origin) &&
        row.lastSeen.getTime() < Math.floor(seenAt.getTime() / 1000) * 1000,
    )
    .map(({ id }) => id);

  if (gone.length === 0) return;
  tx.update(offers)
    .set({ isCurrent: false })
    .where(inArray(offers.id, gone))
    .run();
}

// ---------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------

/**
 * What an answer about an offer is remembered by: its page, whoever sells it
 * there. Two shops on one page sell the same thing.
 */
export function answerKey(
  offer: Pick<RawOffer, "url" | "merchant" | "rawTitle">,
): string {
  return offer.url === null ? listingKey(offer) : offerKey(offer.url);
}

function parseSettled(json: string | null): Answer["settled"] {
  if (json === null) return null;
  try {
    const keys: unknown = JSON.parse(json);
    return new Set(Array.isArray(keys) ? keys.map(String) : []);
  } catch {
    return new Set();
  }
}

/** Everything the user has said about offers of this product. */
export function selectAnswers(
  db: DbExecutor,
  productId: number,
): Map<string, Answer> {
  const rows = db
    .select()
    .from(matches)
    .where(eq(matches.productId, productId))
    .all();

  return new Map(
    rows.map((row) => [
      row.offerKey,
      {
        decision: row.decision,
        bundleCount: row.bundleCount,
        settled: parseSettled(row.settledJson),
      },
    ]),
  );
}

/** Records what the user said, in place of whatever they said before. */
export function recordAnswer(
  tx: DbExecutor,
  productId: number,
  offer: Pick<RawOffer, "url" | "merchant" | "rawTitle">,
  answer: Answer,
  at: Date,
): void {
  const said = {
    source: offer.merchant,
    lastSeen: at,
    decision: answer.decision,
    bundleCount: answer.bundleCount,
    settledJson:
      answer.settled === null ? null : JSON.stringify([...answer.settled]),
  };
  tx.insert(matches)
    .values({ ...said, productId, offerKey: answerKey(offer) })
    .onConflictDoUpdate({
      target: [matches.productId, matches.offerKey],
      set: said,
    })
    .run();
}

/** Leaves an offer to the rules again. */
export function forgetAnswer(
  tx: DbExecutor,
  productId: number,
  key: string,
): void {
  tx.delete(matches)
    .where(and(eq(matches.productId, productId), eq(matches.offerKey, key)))
    .run();
}
