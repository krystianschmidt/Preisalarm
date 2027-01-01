/**
 * The price history as a file: every measurement there is, one line each.
 *
 * Also those that do not count, with the reason. Whoever opens it in a
 * spreadsheet wants to do their own sums, and can only leave out what they see.
 */
import { eq } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { selectAllPricePoints } from "@/db/queries";
import { products, type PricePointRow } from "@/db/schema";
import { toCsv, type Cell } from "@/lib/csv";
import { conditionOf } from "@/lib/match/attributes";
import {
  describeUnknownReason,
  makeUnitLabel,
  parseUnknownReason,
  REASON_NOT_RECORDED,
} from "@/lib/price/format";
import { asMinorUnits, fromMinorUnits } from "@/lib/price/money";
import { comparisonValueOf } from "@/lib/price/stored";
import { parseSpec, type ProductSpec } from "@/lib/spec";

import { describeDisregardReason } from "./disregard";

export interface PriceTable {
  fileName: string;
  content: string;
}

const moment = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const amountOf = (minor: number | null): number | null =>
  minor === null ? null : fromMinorUnits(asMinorUnits(minor));

/** Why a measurement is in no figure, or null where it counts. */
function objectionTo(point: PricePointRow): string | null {
  if (point.disregardedAt !== null) {
    return describeDisregardReason(point.disregardedReason);
  }
  if (point.bundleCount !== null) return null;
  const reason = parseUnknownReason(point.unresolvedReason);
  return reason === null ? REASON_NOT_RECORDED : describeUnknownReason(reason);
}

/** Empty where nobody said, which is most of the time. */
function describeCondition(point: PricePointRow): string | null {
  const condition = conditionOf(point);
  return condition === null
    ? null
    : { new: "neu", used: "gebraucht" }[condition];
}

interface Column {
  name: string;
  of: (point: PricePointRow) => Cell;
}

/** What one and what all of them cost is the same for a single piece. */
function columnsFor({ quantity }: ProductSpec): Column[] {
  const inTotal = makeUnitLabel(quantity, "total");
  return [
    // Without the comma German puts there: with it, Excel sees only text.
    {
      name: "Gemessen",
      of: ({ timestamp }) => moment.format(timestamp).replace(",", ""),
    },
    { name: "Angebot", of: ({ rawTitle }) => rawTitle },
    { name: "Händler", of: ({ source }) => source },
    { name: "Preis", of: ({ price }) => amountOf(price) },
    { name: "davon Versand", of: ({ shipping }) => amountOf(shipping) },
    { name: "Währung", of: ({ currency }) => currency },
    { name: "Stück im Angebot", of: ({ bundleCount }) => bundleCount },
    ...(inTotal === null
      ? []
      : [
          {
            name: `Preis ${inTotal}`,
            of: (point: PricePointRow) =>
              comparisonValueOf(point, { quantity }),
          },
        ]),
    { name: "Zustand", of: describeCondition },
    {
      name: "Zählt",
      of: (point) => (objectionTo(point) === null ? "ja" : "nein"),
    },
    { name: "Warum nicht", of: objectionTo },
    { name: "Link", of: ({ url }) => url },
  ];
}

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

/** Plain letters only, because it travels in a header. */
function fileNameFor(title: string): string {
  const words = title
    .toLowerCase()
    .replace(/[äöüß]/g, (letter) => UMLAUTS[letter] ?? letter)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-|-$/g, "");
  return `preisverlauf${words === "" ? "" : `-${words}`}.csv`;
}

/** Null when there is no such product. */
export function loadPriceTable(
  db: AppDatabase,
  productId: number,
): PriceTable | null {
  const product = db
    .select()
    .from(products)
    .where(eq(products.id, productId))
    .get();
  if (product === undefined) return null;

  const columns = columnsFor(parseSpec(product.specJson));
  return {
    fileName: fileNameFor(product.title),
    content: toCsv([
      columns.map(({ name }) => name),
      ...selectAllPricePoints(db, productId).map((point) =>
        columns.map(({ of }) => of(point)),
      ),
    ]),
  };
}
