import type { Sources } from "../../src/lib/search/sources";

/**
 * Stands in for the search provider. Whatever a test did not say an answer for
 * is refused, so a search nobody meant to spend shows up as a failure.
 */
export function sourcesWith(answers: Partial<Sources>): Sources {
  const refuse = (source: string) => () =>
    Promise.reject(new Error(`Nicht vorgesehen: ${source}`));
  return {
    shopping: refuse("shopping"),
    ebay: refuse("ebay"),
    classifieds: refuse("classifieds"),
    productPage: refuse("productPage"),
    ebayItem: refuse("ebayItem"),
    reports: refuse("reports"),
    ...answers,
  };
}
