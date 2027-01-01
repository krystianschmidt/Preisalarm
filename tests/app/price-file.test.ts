import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "../../app/produkte/[id]/verlauf.csv/route";
import { disregardPricePoint } from "../../src/db/decisions";
import { selectAllPricePoints } from "../../src/db/queries";
import { validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { euroOffer, find, track } from "../helpers/finds";

const boundary = vi.hoisted(() => ({ getDb: vi.fn<() => unknown>() }));
vi.mock("@/db/index", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getDb: boundary.getDb,
}));

const tyres = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16 für Müllers Golf",
  category: "Winterreifen",
  quantity: 4,
  condition: "any",
  searchQueries: ["Winterreifen 205/55 R16"],
  matchRules: { mustInclude: ["205/55"] },
});

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
  boundary.getDb.mockReturnValue(ctx.db);
});
afterEach(() => ctx.cleanup());

const get = (id: string | number) =>
  GET(new Request("http://localhost/"), {
    params: Promise.resolve({ id: String(id) }),
  });

/** The cells by the name of their column. */
async function read(response: Response): Promise<Record<string, string>[]> {
  // `text()` takes the byte order mark away, as a browser does.
  const [head = "", ...lines] = (await response.text()).trimEnd().split("\r\n");
  const names = head.split(";");
  return lines.map((line) => {
    const cells = line.split(";");
    return Object.fromEntries(names.map((name, i) => [name, cells[i] ?? ""]));
  });
}

describe("the price history as a file", () => {
  it("is offered for saving, under the name of the product", async () => {
    const id = track(ctx.db, tyres);

    const { status, headers } = await get(id);

    expect(status).toBe(200);
    expect(headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(headers.get("content-disposition")).toBe(
      'attachment; filename="preisverlauf-winterreifen-205-55-r16-fuer-muellers-golf.csv"',
    );
  });

  it("holds every measurement, with what it comes to for all of them", async () => {
    const id = track(ctx.db, tyres);
    find(
      ctx.db,
      id,
      [
        euroOffer("1 Stück Reifen 205/55 R16", 62.5, {
          merchant: "Reifen24",
          shipping: 5,
          secondHand: true,
        }),
        euroOffer("4x Reifen 205/55 R16", 240, { merchant: "Hof" }),
      ],
      new Date(2027, 0, 5, 6, 0),
    );

    const rows = await read(await get(id));

    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row["Händler"] === "Reifen24")).toEqual({
      Gemessen: "05.01.2027 06:00",
      Angebot: "1 Stück Reifen 205/55 R16",
      Händler: "Reifen24",
      Preis: "67,5",
      "davon Versand": "5",
      Währung: "EUR",
      "Stück im Angebot": "1",
      "Preis für 4 Stück": "270",
      Zustand: "gebraucht",
      Zählt: "ja",
      "Warum nicht": "",
      Link: "https://shop.example/1-st-ck-reifen-205-55-r16",
    });
    expect(rows.find((row) => row["Händler"] === "Hof")).toMatchObject({
      "Stück im Angebot": "4",
      "Preis für 4 Stück": "240",
      // What nobody said stays empty.
      "davon Versand": "",
      Zustand: "",
    });
  });

  it("marks a measurement that does not count, and says why", async () => {
    const id = track(ctx.db, tyres);
    find(ctx.db, id, [euroOffer("4x Reifen 205/55 R16", 240)]);
    const [point] = selectAllPricePoints(ctx.db, id);
    disregardPricePoint(ctx.db, id, point!.id, "wrong-product");

    expect(await read(await get(id))).toMatchObject([
      { Zählt: "nein", "Warum nicht": "Falsches Produkt" },
    ]);
  });

  it("leaves out a column that would repeat the price", async () => {
    const id = track(ctx.db, validateSpec({ ...tyres, quantity: 1 }));
    find(ctx.db, id, [euroOffer("Reifen 205/55 R16", 62.5)]);

    const [row] = await read(await get(id));
    expect(Object.keys(row!)).not.toContainEqual(
      expect.stringMatching(/^Preis für/),
    );
  });

  it.each(["99", "1abc", "0"])("has none for product %s", async (id) => {
    track(ctx.db, tyres);

    const response = await get(id);

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Dieses Produkt gibt es nicht.\n");
  });

  it("saves no empty file when the database cannot be read", async () => {
    boundary.getDb.mockImplementation(() => {
      throw new Error("database is locked");
    });

    await expect(get(1)).rejects.toThrow("database is locked");
  });
});
