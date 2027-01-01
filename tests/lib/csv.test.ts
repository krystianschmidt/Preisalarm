import { describe, expect, it } from "vitest";

import { toCsv } from "../../src/lib/csv";

const MARK = "\uFEFF";

describe("a table for a spreadsheet", () => {
  it("is written the way a German Excel reads it", () => {
    expect(
      toCsv([
        ["Händler", "Preis"],
        ["Müller & Söhne", 1299.5],
        [null, 3],
      ]),
    ).toBe(`${MARK}Händler;Preis\r\nMüller & Söhne;1299,5\r\n;3\r\n`);
  });

  it("keeps what would tear a line apart in one cell", () => {
    expect(toCsv([['4x "Winter"; neu\nmit Felge']])).toBe(
      `${MARK}"4x ""Winter""; neu\nmit Felge"\r\n`,
    );
  });

  it("writes no more decimals than money has", () => {
    // 3 × 33.1 is 99.30000000000001 in here.
    expect(toCsv([[3 * 33.1, 0.1 + 0.2, 12.345]])).toBe(
      `${MARK}99,3;0,3;12,35\r\n`,
    );
  });

  it.each(["=1+1", "+49 221", "-20 % auf alles", "@SUM(A1)", "\t=1+1"])(
    "turns no title into a formula: %s",
    (title) => {
      // Titles come from strangers, and Excel runs what begins like this.
      expect(toCsv([[title]])).toBe(`${MARK}'${title}\r\n`);
    },
  );

  it("leaves numbers below zero numbers", () => {
    expect(toCsv([[-5.5]])).toBe(`${MARK}-5,5\r\n`);
  });
});
