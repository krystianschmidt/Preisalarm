/**
 * Which products the list shows, and in which order.
 *
 * The choice lives in the address: the list stays server-rendered and a
 * filtered view can be linked. It also means that anything can be in there —
 * typed by hand, cut off in a message, given twice. What this module does not
 * know counts as not given.
 *
 * Shared by the page that applies a choice and the bar that offers it, so
 * neither knows a value the other does not. No server code in here: the bar
 * runs in the browser.
 */
import type { ProductSummary } from "@/lib/view/product";

/** Of each list, the first entry is what an address without it means. */
export const STATUS_OPTIONS = [
  { value: "alle", label: "Alle" },
  { value: "aktiv", label: "Aktiv" },
  { value: "pausiert", label: "Pausiert" },
  { value: "ziel", label: "Ziel erreicht" },
  { value: "review", label: "Frage offen" },
  { value: "gekauft", label: "Gekauft" },
] as const;

export const TYPE_OPTIONS = [
  { value: "alle", label: "Alles" },
  { value: "concrete", label: "Modelle" },
  { value: "category", label: "Produktarten" },
] as const;

export const SORT_OPTIONS = [
  { value: "name", label: "Name" },
  { value: "delta", label: "Abstand zum Ziel" },
  { value: "gemessen", label: "Zuletzt gemessen" },
] as const;

export interface ProductFilters {
  status: (typeof STATUS_OPTIONS)[number]["value"];
  type: (typeof TYPE_OPTIONS)[number]["value"];
  sort: (typeof SORT_OPTIONS)[number]["value"];
  q: string;
}

function known<T extends string>(
  options: readonly [{ value: T }, ...{ value: T }[]],
  given: string | undefined,
): T {
  return (options.find(({ value }) => value === given) ?? options[0]).value;
}

export function readFilters(
  params: Record<string, string | string[] | undefined>,
): ProductFilters {
  // A parameter given twice arrives as an array.
  const first = (key: string) => [params[key]].flat()[0];

  return {
    status: known(STATUS_OPTIONS, first("status")),
    type: known(TYPE_OPTIONS, first("type")),
    sort: known(SORT_OPTIONS, first("sort")),
    q: first("q")?.trim() ?? "",
  };
}

/** The address of a choice. What is the default anyway stays out of it. */
export function listHref(filters: ProductFilters): string {
  const defaults = readFilters({});
  const params = new URLSearchParams();

  for (const key of ["status", "type", "sort", "q"] as const) {
    const value = filters[key].trim();
    if (value !== defaults[key]) params.set(key, value);
  }

  const query = params.toString();
  return query === "" ? "/produkte" : `/produkte?${query}`;
}

/** Whether a product can be missing from the list because of the choice. */
export function isNarrowed({ status, type, q }: ProductFilters): boolean {
  return status !== "alle" || type !== "alle" || q !== "";
}

const MATCHES_STATUS: Record<
  ProductFilters["status"],
  (product: ProductSummary) => boolean
> = {
  alle: () => true,
  aktiv: (product) => product.status === "active",
  pausiert: (product) => product.status === "paused",
  ziel: ({ status, delta }) =>
    status !== "done" && delta?.targetReached === true,
  review: (product) => product.hasOpenReview,
  gekauft: (product) => product.status === "done",
};

/** Largest first; a product without a value has none to be ordered by. */
const ORDER_VALUE: Record<
  Exclude<ProductFilters["sort"], "name">,
  (product: ProductSummary) => number
> = {
  delta: ({ delta }) => (delta === null ? -1 : Math.abs(delta.fraction)),
  gemessen: ({ lastMeasuredAt }) => lastMeasuredAt?.getTime() ?? -1,
};

/** What is bought stands last, whatever the rest is ordered by. */
export function applyFilters(
  products: readonly ProductSummary[],
  { status, type, sort, q }: ProductFilters,
): ProductSummary[] {
  const wanted = q.toLowerCase();
  const byTitle = (a: ProductSummary, b: ProductSummary) =>
    a.title.localeCompare(b.title, "de");
  const isOver = ({ status }: ProductSummary) => Number(status === "done");

  return products
    .filter(
      (product) =>
        MATCHES_STATUS[status](product) &&
        (type === "alle" || product.type === type) &&
        product.title.toLowerCase().includes(wanted),
    )
    .sort(
      (a, b) =>
        isOver(a) - isOver(b) ||
        (sort === "name" ? 0 : ORDER_VALUE[sort](b) - ORDER_VALUE[sort](a)) ||
        byTitle(a, b),
    );
}
