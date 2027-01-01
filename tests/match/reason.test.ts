import { describe, expect, it } from "vitest";

import type { UncertainReason } from "../../src/lib/match/filter";
import {
  parseUncertainReason,
  serializeUncertainReason,
} from "../../src/lib/match/reason";

const reasons: UncertainReason[] = [
  { rule: "not-discriminating" },
  { rule: "unresolved-unit", detail: "absent-marker" },
  { rule: "uncheckable-attribute", attribute: "load_index", required: "94" },
  { rule: "unstated-attribute", attribute: "size", required: "205/55 R16" },
  { rule: "assistant", doubt: "Der Titel nennt keine Größe." },
];

describe("uncertain reason round trip", () => {
  it.each(reasons)("survives storage and recovery: %o", (reason) => {
    const stored = serializeUncertainReason(reason);

    expect(parseUncertainReason(stored.rule, stored.detail)).toEqual(reason);
  });

  it("stores the rule where it can be compared without parsing", () => {
    // The point of the column: grouping by cause must not require reading
    // prose or deserializing a payload.
    const stored = serializeUncertainReason({ rule: "not-discriminating" });

    expect(stored.rule).toBe("not-discriminating");
    expect(stored.detail).toBeNull();
  });

  it("keeps a payload when the rule has one", () => {
    const stored = serializeUncertainReason({
      rule: "uncheckable-attribute",
      attribute: "season",
      required: "winter",
    });

    expect(stored.detail).not.toBeNull();
    expect(stored.detail).toContain("season");
    // The discriminant lives in its own column and is not duplicated.
    expect(stored.detail).not.toContain("uncheckable-attribute");
  });
});

describe("unreadable stored reasons", () => {
  // Every case here returns null rather than throwing. A review screen that
  // crashed on one bad row would hide every other question on it.

  it("treats a row written before the columns existed as reasonless", () => {
    expect(parseUncertainReason(null, null)).toBeNull();
  });

  it("returns null for a rule this build does not know", () => {
    expect(parseUncertainReason("invented-later", null)).toBeNull();
  });

  it("returns null when the payload is not valid JSON", () => {
    expect(parseUncertainReason("unresolved-unit", "{ nope")).toBeNull();
  });

  it("returns null when the payload does not fit the rule", () => {
    expect(
      parseUncertainReason("uncheckable-attribute", JSON.stringify({})),
    ).toBeNull();
  });

  it("returns null for a unit problem this build does not know", () => {
    expect(
      parseUncertainReason(
        "unresolved-unit",
        JSON.stringify({ detail: "invented-later" }),
      ),
    ).toBeNull();
  });

  it("returns null when the payload is an array", () => {
    expect(parseUncertainReason("unresolved-unit", "[1,2]")).toBeNull();
  });

  it("returns null when a payload field has the wrong type", () => {
    expect(
      parseUncertainReason(
        "uncheckable-attribute",
        JSON.stringify({ attribute: "size", required: 94 }),
      ),
    ).toBeNull();
  });

  it("recovers a payload-free rule even with a stray payload", () => {
    // Tolerated: the discriminant alone determines this reason.
    expect(parseUncertainReason("not-discriminating", "{}")).toEqual({
      rule: "not-discriminating",
    });
  });
});
