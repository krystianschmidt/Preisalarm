import { describe, expect, it } from "vitest";

import { makeDeltaView } from "@/lib/price/format";
import {
  applyFilters,
  isNarrowed,
  listHref,
  readFilters,
} from "@/lib/ui/product-filters";
import { makeSummary } from "../helpers/summary";

const NONE = readFilters({});

const tyres = makeSummary({
  id: 1,
  title: "Winterreifen 205/55 R16",
  type: "category",
  delta: makeDeltaView(512, 480),
  lastMeasuredAt: new Date("2026-01-02T06:00:00"),
});
const headphones = makeSummary({
  id: 2,
  title: "Sony WH-1000XM5",
  type: "concrete",
  delta: makeDeltaView(200, 279),
  lastMeasuredAt: new Date("2025-12-31T06:00:00"),
});
const rover = makeSummary({
  id: 3,
  title: "LEGO Technic Rover",
  type: "concrete",
  status: "paused",
});
const shoes = makeSummary({
  id: 4,
  title: "Laufschuhe",
  type: "category",
  hasOpenReview: true,
});
const all = [tyres, headphones, rover, shoes];

const titles = (params: Parameters<typeof readFilters>[0]) =>
  applyFilters(all, readFilters(params)).map((product) => product.title);

describe("reading the address", () => {
  it("takes what is there", () => {
    expect(
      readFilters({ status: "ziel", type: "category", sort: "delta", q: "so" }),
    ).toEqual({ status: "ziel", type: "category", sort: "delta", q: "so" });
  });

  it("treats an unknown value as not given", () => {
    expect(
      readFilters({ status: "kaputt", type: "<script>", sort: "constructor" }),
    ).toEqual(NONE);
  });

  it("takes the first of a repeated parameter", () => {
    // `?q=a&q=b` arrives as an array and used to end in a crash.
    expect(readFilters({ q: ["sony", "bose"], status: ["aktiv", "ziel"] }))
      // prettier-ignore
      .toEqual({ ...NONE, q: "sony", status: "aktiv" });
  });

  it("ignores blanks around the search text", () => {
    expect(readFilters({ q: "  sony " }).q).toBe("sony");
    expect(isNarrowed(readFilters({ q: "   " }))).toBe(false);
  });
});

describe("writing the address", () => {
  it("leaves out what is the default anyway", () => {
    expect(listHref(NONE)).toBe("/produkte");
  });

  it("can be read back", () => {
    const filters = readFilters({
      status: "review",
      type: "concrete",
      sort: "gemessen",
      q: "Größe 44 & mehr",
    });
    const params = new URL(listHref(filters), "http://localhost").searchParams;

    expect(readFilters(Object.fromEntries(params))).toEqual(filters);
  });
});

describe("narrowing the list", () => {
  it.each([
    ["aktiv", ["Laufschuhe", "Sony WH-1000XM5", "Winterreifen 205/55 R16"]],
    ["pausiert", ["LEGO Technic Rover"]],
    ["ziel", ["Sony WH-1000XM5"]],
    ["review", ["Laufschuhe"]],
  ])("by status %s", (status, expected) => {
    expect(titles({ status })).toEqual(expected);
  });

  it("by type", () => {
    expect(titles({ type: "category" })).toEqual([
      "Laufschuhe",
      "Winterreifen 205/55 R16",
    ]);
  });

  it("by title, whatever the case", () => {
    expect(titles({ q: "SONY" })).toEqual(["Sony WH-1000XM5"]);
  });

  it("by everything at once", () => {
    expect(titles({ type: "concrete", status: "aktiv", q: "o" })).toEqual([
      "Sony WH-1000XM5",
    ]);
  });

  it("knows whether anything is narrowed at all", () => {
    expect(isNarrowed(NONE)).toBe(false);
    expect(isNarrowed(readFilters({ sort: "delta" }))).toBe(false);
    expect(isNarrowed(readFilters({ q: "x" }))).toBe(true);
    expect(isNarrowed(readFilters({ status: "aktiv" }))).toBe(true);
    expect(isNarrowed(readFilters({ type: "concrete" }))).toBe(true);
  });
});

describe("sorting the list", () => {
  it("by name unless asked otherwise", () => {
    expect(titles({})).toEqual([
      "Laufschuhe",
      "LEGO Technic Rover",
      "Sony WH-1000XM5",
      "Winterreifen 205/55 R16",
    ]);
  });

  it("by the size of the distance, products without one last", () => {
    // −28 % is further away than +7 %, and "no target" is no distance at all.
    expect(titles({ sort: "delta" })).toEqual([
      "Sony WH-1000XM5",
      "Winterreifen 205/55 R16",
      "Laufschuhe",
      "LEGO Technic Rover",
    ]);
  });

  it("by the moment of the last price, across the turn of a year", () => {
    // Compared as text, „31.12.“ came after „02.01.“ and stayed on top.
    expect(titles({ sort: "gemessen" })).toEqual([
      "Winterreifen 205/55 R16",
      "Sony WH-1000XM5",
      "Laufschuhe",
      "LEGO Technic Rover",
    ]);
  });

  it("does not touch what it was given", () => {
    applyFilters(all, readFilters({ sort: "delta" }));

    expect(all.map((product) => product.id)).toEqual([1, 2, 3, 4]);
  });
});

describe("what is bought", () => {
  // Under its target and with a question left over, as it may well be.
  const bought = makeSummary({
    id: 5,
    title: "Akkuschrauber",
    status: "done",
    delta: makeDeltaView(90, 180),
    lastMeasuredAt: new Date("2026-06-01T06:00:00"),
  });
  const shown = (params: Parameters<typeof readFilters>[0]) =>
    applyFilters([bought, ...all], readFilters(params)).map(({ id }) => id);

  it("stands last, whatever the list is sorted by", () => {
    for (const sort of ["name", "delta", "gemessen"]) {
      expect(shown({ sort }).at(-1)).toBe(bought.id);
    }
  });

  it("is found under its own word and under no other", () => {
    expect(shown({ status: "gekauft" })).toEqual([bought.id]);
    for (const status of ["aktiv", "pausiert", "ziel", "review"]) {
      expect(shown({ status })).not.toContain(bought.id);
    }
  });
});
