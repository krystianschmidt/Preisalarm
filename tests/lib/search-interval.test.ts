import { describe, expect, it } from "vitest";

import type { Schedule, SearchInterval } from "../../src/lib/schedule";
import { shortRhythm } from "../../src/lib/ui/search-interval";

const at = (...times: string[]): Schedule => ({ kind: "times", times });

describe("the rhythm beside a product", () => {
  it.each<[SearchInterval, string]>([
    ["daily", "täglich"],
    ["every-2-days", "alle 2 Tage"],
    ["weekly", "wöchentlich"],
    ["manual", "nur auf Wunsch"],
  ])("names %s whatever the times are", (interval, label) => {
    expect(shortRhythm(interval, at("06:00"))).toBe(label);
    expect(shortRhythm(interval, at("06:00", "18:00"))).toBe(label);
  });

  it("says what every planned search comes to", () => {
    expect(shortRhythm("every-run", at("06:00"))).toBe("täglich");
    expect(shortRhythm("every-run", at("06:00", "12:00", "18:00"))).toBe(
      "3× täglich",
    );
  });

  it("does not count what an expression of its own comes to", () => {
    const cron: Schedule = { kind: "cron", expression: "*/30 * * * *" };

    expect(shortRhythm("every-run", cron)).toBe("bei jeder Suche");
  });
});
