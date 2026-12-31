import { describe, expect, it } from "vitest";
import type { RejectReason } from "@/lib/match/filter";
import { RejectionTally, rejectionKey } from "@/lib/match/rejectionTally";

/** One reason per rule, and what the tally keeps of it. */
const REASONS: [RejectReason, string][] = [
  [{ rule: "required-tokens", missingToken: "R16" }, "R16"],
  [
    { rule: "required-attributes", attribute: "size", required: "205/55 R16" },
    "size",
  ],
  [{ rule: "brand", allowed: ["Continental", "Michelin"] }, ""],
  [{ rule: "condition", required: "new", found: "used" }, "new"],
  [{ rule: "monthly-rate" }, ""],
  [{ rule: "currency", required: "EUR" }, "EUR"],
  [
    { rule: "price", bound: "below", comparisonValue: 12.34, threshold: 480 },
    "below",
  ],
];

describe("rejectionKey", () => {
  it.each(REASONS)(
    "keeps what the specification asked for: %o",
    (r, detail) => {
      expect(rejectionKey(r)).toEqual({ rule: r.rule, detail });
    },
  );

  it("leaves out what the offer said, the two rules that record it included", () => {
    const stored = JSON.stringify(REASONS.map(([r]) => rejectionKey(r)));
    expect(stored).not.toContain("used");
    expect(stored).not.toContain("12.34");
  });
});

describe("RejectionTally", () => {
  it("counts per rule and detail, most frequent first", () => {
    const tally = new RejectionTally();
    tally.add({ rule: "required-tokens", missingToken: "R16" });
    tally.add({ rule: "currency", required: "EUR" });
    tally.add({ rule: "currency", required: "EUR" });
    tally.add({ rule: "currency", required: "EUR" });
    tally.add({ rule: "required-tokens", missingToken: "205/55" });
    tally.add({ rule: "required-tokens", missingToken: "205/55" });

    expect(tally.entries()).toEqual([
      { rule: "currency", detail: "EUR", count: 3 },
      { rule: "required-tokens", detail: "205/55", count: 2 },
      { rule: "required-tokens", detail: "R16", count: 1 },
    ]);
  });

  it("adds up offers whose price missed by different amounts", () => {
    const tally = new RejectionTally();
    for (const comparisonValue of [12.34, 9.99, 0.5]) {
      tally.add({
        rule: "price",
        bound: "below",
        comparisonValue,
        threshold: 480,
      });
    }

    expect(tally.entries()).toEqual([
      { rule: "price", detail: "below", count: 3 },
    ]);
  });

  it("is empty when nothing was turned away", () => {
    expect(new RejectionTally().entries()).toEqual([]);
  });
});
