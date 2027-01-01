/** Everything that can be asked of the search provider. */
import { fetchEbayItem, searchEbay, type EbayQuestion } from "./ebay";
import { searchClassifieds, searchReports, type Report } from "./google";
import type { OfferPage, RawOffer } from "./offer";
import { fetchProductPage, type ProductPage } from "./product-page";
import { searchGoogleShopping } from "./serpapi";

export interface Sources {
  shopping: (query: string) => Promise<RawOffer[]>;
  ebay: (question: EbayQuestion) => Promise<RawOffer[]>;
  classifieds: (query: string) => Promise<RawOffer[]>;
  /** The page an offer's token opens, with every shop that has the product. */
  productPage: (token: string) => Promise<ProductPage | null>;
  /** A listing's own page, by its number. */
  ebayItem: (item: string) => Promise<OfferPage | null>;
  /** Pages with tests and experiences. */
  reports: (model: string) => Promise<Report[]>;
}

/** The real ones. **Every call spends quota.** */
export const LIVE_SOURCES: Sources = {
  shopping: (query) => searchGoogleShopping(query),
  ebay: (question) => searchEbay(question),
  classifieds: (query) => searchClassifieds(query),
  productPage: (token) => fetchProductPage(token),
  ebayItem: (item) => fetchEbayItem(item),
  reports: (model) => searchReports(model),
};
