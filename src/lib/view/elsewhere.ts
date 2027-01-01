/**
 * Where the user can look on their own, with the search filled in.
 *
 * Links and nothing more: neither idealo nor Kleinanzeigen may be asked by a
 * program, and both know offers the search engine does not.
 */
import { usedLimitOf, usedQueryOf, type ProductSpec } from "@/lib/spec";

export interface Elsewhere {
  label: string;
  url: string;
}

/** What a used one may cost, for the whole quantity and in full euros. */
function limitOf(spec: ProductSpec): number | null {
  const target = spec.priceThreshold;
  const amount = usedLimitOf(spec) ?? target?.amount;
  if (amount === undefined) return null;
  return Math.ceil(
    target?.scope === "per_unit" ? amount * spec.quantity : amount,
  );
}

export function linksElsewhere(spec: ProductSpec): Elsewhere[] {
  const query = spec.searchQueries[0] ?? spec.title;
  const links: Elsewhere[] = [
    {
      label: "idealo",
      url: `https://www.idealo.de/preisvergleich/MainSearchProductCategory.html?${new URLSearchParams({ q: query })}`,
    },
  ];
  if (spec.condition === "new") return links;

  const usedQuery = usedQueryOf(spec);
  const limit = limitOf(spec);
  const words = encodeURIComponent(
    usedQuery.toLowerCase().trim().replace(/\s+/g, "-"),
  );
  return [
    {
      label: "Kleinanzeigen",
      url: `https://www.kleinanzeigen.de/s-${limit === null ? "" : `preis::${limit}/`}${words}/k0`,
    },
    {
      label: "eBay",
      url: `https://www.ebay.de/sch/i.html?${new URLSearchParams({
        _nkw: usedQuery,
        // Used, and to be bought without an auction.
        LH_ItemCondition: "3000",
        LH_BIN: "1",
        ...(limit === null ? {} : { _udhi: String(limit) }),
      })}`,
    },
    ...links,
  ];
}
