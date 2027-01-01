/**
 * Which model an offer is of.
 *
 * Whoever looks for a kind of product finds the same one ten times over, under
 * ten titles. Grouped by model it is one entry with ten sellers.
 *
 * The assistant names the model. Without it only a designation can be
 * recognised, such as `KG36NVIEB`. A title that says neither can still stand on
 * the page of a product at Google. Two offers are never put together on less
 * than that: a wrong pair would show one model at the price of another.
 */
import type { OfferReading } from "@/lib/assistant/reading";
import type { RawOffer } from "@/lib/search/offer";
import type { ProductSpec } from "@/lib/spec";

import { containsName } from "./terms";

export interface ModelName {
  /** The same however it is spelled. */
  key: string;
  name: string;
}

const keyOf = (name: string): string =>
  name.toUpperCase().replace(/[^\p{L}\d]/gu, "");

/** Capitals and digits in one piece, at least five of them. */
const DESIGNATION =
  /(?<![\p{L}\d])[A-Z\d](?:[A-Z\d]|[-/](?=[A-Z\d])){4,}(?![\p{L}\d])/gu;

/** Looks like a designation and is on many models: sizes, marks, chips. */
const COMMON =
  /^(?:\d+[A-Z]{1,3}|\d+X\d+.*|[12]\d{2}\d{2}Z?R\d{2}.*|3PMSF|IPX?\d+.*|DOT\d+|USB.*|WIFI\d.*|HDMI\d.*|(?:RTX|GTX|RX)\d+.*)$/;

/** The designation a title names, such as `KG36NVIEB`. */
export function designationIn(title: string): string | null {
  const found = [...title.matchAll(DESIGNATION)]
    .map(([text]) => text)
    .filter((text) => /[A-Z]/.test(text) && /\d/.test(text))
    .filter((text) => !COMMON.test(keyOf(text)));
  // The longest says most.
  return found.reduce<string | null>(
    (best, text) => (best === null || text.length > best.length ? text : best),
    null,
  );
}

/**
 * By the name alone, so a model has one key whoever named it. A designation is
 * one maker's. „Classic 3“ may be anybody's and needs the brand beside it.
 */
const named = (name: string): ModelName => ({
  key: keyOf(designationIn(name) ?? name),
  name,
});

export function modelOf(
  spec: Pick<ProductSpec, "type" | "brandAllowlist">,
  { rawTitle, product }: Pick<RawOffer, "rawTitle" | "product">,
  reading: OfferReading | null,
): ModelName | null {
  // Every offer that fits is of the one model that is being looked for.
  if (spec.type === "concrete") return null;

  const model = reading?.model ?? designationIn(rawTitle);
  if (model == null || keyOf(model) === "") {
    return product === null ? null : named(product);
  }

  const brand =
    reading?.brand ??
    spec.brandAllowlist.find((name) => containsName(rawTitle, name)) ??
    // Most titles begin with it. Where the assistant saw none, they do not.
    (reading === null ? /^\p{L}[\p{L}&-]+/u.exec(rawTitle)?.[0] : null);
  return named(
    brand == null || containsName(model, brand) ? model : `${brand} ${model}`,
  );
}
