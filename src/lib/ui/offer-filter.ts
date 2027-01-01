/**
 * Which offers of a product are shown.
 *
 * In the address, like the choice of products in `product-filters.ts`: what is
 * not known there counts as not given.
 */
export type ConditionFilter = "all" | "new" | "used";

export interface OfferFilter {
  condition: ConditionFilter;
  /** One of the variants or brands on the page. Null shows all of them. */
  variant: string | null;
}

export const EVERY_OFFER: OfferFilter = { condition: "all", variant: null };

const CONDITIONS = new Map<unknown, ConditionFilter>([
  ["neu", "new"],
  ["gebraucht", "used"],
]);

export function readOfferFilter({
  zustand,
  nur,
}: Record<string, string | string[] | undefined>): OfferFilter {
  const variant = typeof nur === "string" ? nur.trim() : "";
  return {
    condition: CONDITIONS.get(zustand) ?? "all",
    variant: variant === "" ? null : variant,
  };
}

export function offersHref(
  productId: number,
  { condition, variant }: OfferFilter,
): string {
  const params = new URLSearchParams();
  for (const [word, meaning] of CONDITIONS) {
    if (meaning === condition) params.set("zustand", String(word));
  }
  if (variant !== null) params.set("nur", variant);

  const query = params.toString();
  return `/produkte/${productId}${query === "" ? "" : `?${query}`}`;
}
