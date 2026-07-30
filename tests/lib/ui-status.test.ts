import { describe, expect, it } from "vitest";

import {
  STATUS_BADGES,
  TYPE_BADGES,
  type ProductStatusToken,
} from "../../src/lib/ui/status";

/**
 * Derived from the table, not written out again.
 *
 * A second hand-written list would pass while a newly added token went
 * unchecked — which is exactly how this module reached 0 % and stayed there.
 * Iterating the table means a new token is covered the moment it exists.
 */
const STATUS_TOKENS = Object.keys(STATUS_BADGES) as ProductStatusToken[];
const TYPE_TOKENS = Object.keys(TYPE_BADGES) as ("category" | "concrete")[];

describe("every status token is renderable", () => {
  it("has a non-empty German label", () => {
    for (const token of STATUS_TOKENS) {
      const badge = STATUS_BADGES[token];
      expect(badge.label.trim(), `label for ${token}`).not.toBe("");
    }
  });

  it("has both a text and a background class", () => {
    // Label and colours live together so no call site can pair them wrongly.
    // A half-filled entry would render as unstyled text and look deliberate.
    for (const token of STATUS_TOKENS) {
      const { className } = STATUS_BADGES[token];
      expect(className, `text class for ${token}`).toMatch(/\btext-/);
      expect(className, `background class for ${token}`).toMatch(/\bbg-/);
    }
  });

  it("uses design tokens, never a literal colour", () => {
    // A hex value in a component is a defect by convention; the same holds
    // for the table the components read from.
    for (const token of STATUS_TOKENS) {
      expect(STATUS_BADGES[token].className).not.toMatch(/#[0-9a-f]{3,8}/i);
    }
  });

  it("gives each status its own label", () => {
    // Two statuses reading the same is indistinguishable from a bug at the
    // call site, and only a person looking at the screen would notice.
    const labels = STATUS_TOKENS.map((token) => STATUS_BADGES[token].label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe("the statuses that must not be confused", () => {
  it("does not let a paused product read as active", () => {
    // The one pairing with a real consequence: pausing is the only complete
    // brake the system has, and a product that reads as active while paused
    // would have the user waiting for alerts that will never come.
    expect(STATUS_BADGES.pausiert.label).not.toBe(STATUS_BADGES.aktiv.label);
    expect(STATUS_BADGES.pausiert.label).toMatch(/pausiert/i);
  });

  it("colours a paused product neutrally, not as good news", () => {
    expect(STATUS_BADGES.pausiert.className).not.toContain("good");
  });

  it("marks a reached target as good news", () => {
    expect(STATUS_BADGES.ziel.className).toContain("good");
  });

  it("marks an outstanding review as needing attention", () => {
    expect(STATUS_BADGES.review.className).toContain("warn");
  });
});

describe("type badges", () => {
  it("labels both product types distinctly", () => {
    const labels = TYPE_TOKENS.map((token) => TYPE_BADGES[token].label);

    expect(new Set(labels).size).toBe(labels.length);
    expect(TYPE_BADGES.category.label).toBe("Kategorie");
    expect(TYPE_BADGES.concrete.label).toBe("Konkret");
  });

  it("carries a text and a background class, without literal colours", () => {
    for (const token of TYPE_TOKENS) {
      const { className } = TYPE_BADGES[token];
      expect(className).toMatch(/\btext-/);
      expect(className).toMatch(/\bbg-/);
      expect(className).not.toMatch(/#[0-9a-f]{3,8}/i);
    }
  });
});
