/**
 * What one run has found for one product, every listing once.
 *
 * Several queries return the same offer, Google shows some of what eBay has,
 * and a product's page names shops the search named already. Measured twice, an
 * offer would count twice.
 */
import { listingKey, type OfferPage, type RawOffer } from "@/lib/search/offer";

const EBAY = /^ebay\b/i;

const sameText = (a: string | null, b: string | null): boolean =>
  a !== null && b !== null && a.toLowerCase() === b.toLowerCase();

export class Finds {
  private readonly byKey = new Map<string, RawOffer>();
  /** Everything the searches brought, repeats included. */
  seen = 0;
  repeats = 0;

  get offers(): RawOffer[] {
    return [...this.byKey.values()];
  }

  add(found: readonly RawOffer[]): void {
    for (const offer of found) {
      this.seen += 1;
      const key = listingKey(offer);
      if (this.byKey.has(key)) this.repeats += 1;
      else this.byKey.set(key, offer);
    }
  }

  /**
   * What eBay itself lists replaces what Google shows of it: the same offer,
   * with seller, condition and shipping.
   */
  addFromEbay(found: readonly RawOffer[]): void {
    for (const [key, shown] of this.byKey) {
      const listed = found.some(
        ({ rawTitle, price }) =>
          EBAY.test(shown.merchant ?? "") &&
          shown.price === price &&
          sameText(shown.rawTitle, rawTitle),
      );
      if (!listed) continue;
      this.byKey.delete(key);
      this.repeats += 1;
    }
    this.add(found);
  }

  /**
   * The shops on a product's page. One that was found already is told what it
   * charges for shipping and where its own page is.
   *
   * `sameProduct` says whether an offer is of the product the page is about: a
   * shop may well sell another one at the same price.
   *
   * Returns the key of every offer that is listed there.
   */
  addStores(
    stores: readonly RawOffer[],
    sameProduct: (offer: RawOffer) => boolean,
  ): string[] {
    return stores.map((store) => {
      const known = this.offers.find(
        (offer) =>
          offer.origin === "shopping" &&
          offer.price === store.price &&
          sameText(offer.merchant, store.merchant) &&
          (sameText(offer.rawTitle, store.rawTitle) || sameProduct(offer)),
      );
      if (known === undefined) {
        this.add([store]);
        return listingKey(store);
      }
      this.seen += 1;
      this.repeats += 1;
      const key = listingKey(known);
      this.byKey.set(key, {
        ...known,
        shipping: store.shipping,
        shopUrl: store.url,
      });
      return key;
    });
  }

  /** Notes of these offers which product they belong to. */
  fileUnder(product: string, keys: readonly string[]): void {
    for (const key of keys) {
      const offer = this.byKey.get(key);
      if (offer !== undefined) this.byKey.set(key, { ...offer, product });
    }
  }

  /** Notes of an offer what its page says. */
  note(key: string, page: OfferPage): void {
    const offer = this.byKey.get(key);
    if (offer !== undefined) this.byKey.set(key, { ...offer, page });
  }

  /**
   * Keeps what was learned about an offer on an earlier day. The page that said
   * so is opened for one product per run.
   *
   * What the page said of it while it is called the same. Under another title
   * there may be another thing behind the address.
   *
   * Shipping only while the price is the same: an offer must not get cheaper by
   * it on the days its page is not opened.
   *
   * And what an advertisement asks: the preview that said so is another one
   * every day.
   */
  recall(earlier: readonly RawOffer[]): void {
    for (const before of earlier) {
      const key = listingKey(before);
      const now = this.byKey.get(key);
      if (now === undefined) continue;
      const unchanged =
        now.shopUrl === null &&
        now.price === before.price &&
        now.currency === before.currency;
      this.byKey.set(key, {
        ...now,
        product: now.product ?? before.product,
        page:
          now.page ?? (now.rawTitle === before.rawTitle ? before.page : null),
        ...(unchanged && {
          shipping: now.shipping ?? before.shipping,
          shopUrl: before.shopUrl,
        }),
        ...(now.origin === "classifieds" &&
          now.price === null && {
            price: before.price,
            currency: before.currency,
            negotiable: before.negotiable,
            pickupOnly: now.pickupOnly ?? before.pickupOnly,
          }),
      });
    }
  }
}
