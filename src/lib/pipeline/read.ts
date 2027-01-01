/**
 * What the assistant has read about the offers of a product, and what is left
 * to read.
 *
 * A title is read once. Ten shops that write the same one cost one reading, and
 * so does tomorrow's run. Once more where somebody has looked at the page.
 */
import type { AppDatabase } from "@/db/index";
import {
  answerKey,
  selectOffers,
  storeFindings,
  type FoundOffer,
  type Sighting,
} from "@/db/offers";
import type { OfferReader } from "@/lib/assistant/read-offers";
import {
  basesFor,
  readingBasis,
  type OfferReading,
} from "@/lib/assistant/reading";
import { decideOffer } from "@/lib/match/decide";
import type { RawOffer, Worded } from "@/lib/search/offer";

import { settle } from "./settle";
import { readStanding, situationOf, type Standing } from "./situation";

export class Readings {
  private readonly byBasis = new Map<string, OfferReading>();

  constructor(
    private readonly standing: Standing,
    /** The offers on record, with what was read about them. */
    private readonly rows: readonly FoundOffer[],
  ) {
    for (const { reading, readFor } of rows) {
      if (reading !== null && readFor !== null) {
        this.byBasis.set(readFor, reading);
      }
    }
  }

  private basisOf(offer: Worded): string | undefined {
    return basesFor(this.standing.spec, offer).find((basis) =>
      this.byBasis.has(basis),
    );
  }

  of(offer: Worded): OfferReading | null {
    return this.byBasis.get(this.basisOf(offer) ?? "") ?? null;
  }

  /** The offer as it goes on record. */
  sighting(offer: RawOffer): Sighting {
    return {
      offer,
      reading: this.of(offer),
      readFor: this.basisOf(offer) ?? null,
    };
  }

  /**
   * Has every offer read that needs it. Not where a rule or the user has said
   * no: that stands, whatever is read.
   *
   * Returns what went wrong, if anything did.
   */
  async complete(
    offers: readonly RawOffer[],
    read: OfferReader,
  ): Promise<string | null> {
    const { spec } = this.standing;
    const unread = new Map<string, Worded>();
    for (const offer of offers) {
      const basis = readingBasis(spec, offer);
      if (this.byBasis.has(basis)) continue;
      const { verdict } = decideOffer(
        situationOf(this.standing, offer, null, null),
      );
      if (verdict === "rejected" || verdict === "excluded") continue;
      unread.set(basis, offer);
    }
    if (unread.size === 0) return null;

    const { readings, problem } = await read({
      spec,
      offers: [...unread.values()],
      examples: this.examples(),
      models: this.models(),
    });
    for (const [offer, reading] of readings) {
      this.byBasis.set(readingBasis(spec, offer), reading);
    }
    return problem;
  }

  private examples() {
    return this.rows.flatMap(({ offer }) => {
      const answer = this.standing.answers.get(answerKey(offer));
      return answer === undefined
        ? []
        : [{ title: offer.rawTitle, fits: answer.decision === "accepted" }];
    });
  }

  private models() {
    return this.rows.flatMap(({ reading }) =>
      reading?.model == null
        ? []
        : [{ brand: reading.brand, model: reading.model }],
    );
  }
}

/**
 * Reads what no run has read yet, after the assistant was switched on or the
 * product was described anew. Spends no search.
 */
export async function readProduct(
  db: AppDatabase,
  productId: number,
  read: OfferReader,
): Promise<{ problem: string | null; questions: number } | null> {
  const standing = readStanding(db, productId);
  if (standing === null) return null;

  const rows = selectOffers(db, productId);
  const current = rows.filter((row) => row.isCurrent).map(({ offer }) => offer);
  const readings = new Readings(standing, rows);
  const problem = await readings.complete(current, read);

  return db.transaction((tx) => {
    // Edited in the meantime, or deleted: what counts is what is there now.
    const now = readStanding(tx, productId);
    if (now === null) return null;
    storeFindings(
      tx,
      productId,
      current.map((offer) => readings.sighting(offer)),
    );
    return { problem, questions: settle(tx, now).questions };
  });
}
