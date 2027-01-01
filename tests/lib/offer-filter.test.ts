/** Which offers of a product are shown, as it stands in the address. */
import { describe, expect, it } from "vitest";

import {
  EVERY_OFFER,
  offersHref,
  readOfferFilter,
} from "@/lib/ui/offer-filter";

describe("reading the address", () => {
  it("takes what is there", () => {
    expect(readOfferFilter({ zustand: "neu", nur: "5060 Ti" })).toEqual({
      condition: "new",
      variant: "5060 Ti",
    });
    expect(readOfferFilter({ zustand: "gebraucht" })).toEqual({
      condition: "used",
      variant: null,
    });
  });

  it("counts what it does not know as not given", () => {
    for (const params of [
      {},
      { zustand: "kaputt", nur: "  " },
      { zustand: ["neu", "gebraucht"], nur: ["A", "B"] },
    ]) {
      expect(readOfferFilter(params)).toEqual(EVERY_OFFER);
    }
  });
});

it("writes an address that reads the same", () => {
  expect(offersHref(7, EVERY_OFFER)).toBe("/produkte/7");
  for (const filter of [
    { condition: "used", variant: null },
    { condition: "all", variant: "205/55 R16 & mehr" },
    { condition: "new", variant: "5060 Ti" },
  ] as const) {
    const { searchParams } = new URL(offersHref(7, filter), "http://x");
    expect(readOfferFilter(Object.fromEntries(searchParams))).toEqual(filter);
  }
});
