import { describe, expect, it } from "vitest";

import { formatDay, formatWhen } from "../../src/lib/view/when";

const now = new Date(2026, 11, 31, 23, 50);

describe("a moment in words", () => {
  it.each([
    [new Date(2026, 11, 31, 6, 0), "heute 06:00"],
    [new Date(2026, 11, 30, 23, 59), "gestern 23:59"],
    // Ten minutes away, and the next day and year all the same.
    [new Date(2027, 0, 1, 0, 0), "morgen 00:00"],
    [new Date(2027, 0, 7, 18, 0), "07.01., 18:00"],
    [new Date(2026, 11, 24, 18, 0), "24.12., 18:00"],
  ])("%s is „%s“", (moment, expected) => {
    expect(formatWhen(moment, now)).toBe(expected);
  });

  it("can do without the time", () => {
    expect(formatDay(new Date(2027, 0, 1), now)).toBe("morgen");
    expect(formatDay(new Date(2027, 0, 9), now)).toBe("09.01.");
  });
});
