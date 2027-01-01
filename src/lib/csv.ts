/**
 * Tables for a spreadsheet, the way a German Excel opens them without asking:
 * semicolons, a comma in the numbers, and the mark without which it takes
 * UTF-8 for something else.
 */

/** Text from outside, a number with at most two decimals, or nothing. */
export type Cell = string | number | null;

const BYTE_ORDER_MARK = "\uFEFF";

/** What a spreadsheet would run as a formula instead of showing it. */
const FORMULA = /^[=+\-@\t\r]/;

function write(cell: Cell): string {
  if (cell === null) return "";
  if (typeof cell === "number") {
    // Three times 33,10 are 99,30000000000001 here and nowhere else.
    return String(Number(cell.toFixed(2))).replace(".", ",");
  }
  const text = FORMULA.test(cell) ? `'${cell}` : cell;
  return /[";\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows: readonly (readonly Cell[])[]): string {
  const lines = rows.map((row) => row.map(write).join(";"));
  return `${BYTE_ORDER_MARK}${lines.join("\r\n")}\r\n`;
}
