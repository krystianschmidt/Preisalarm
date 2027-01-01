/** How many pages a run may open, next to the searches it takes anyway. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setSearchInterval } from "../../src/db/mutations";
import { selectActiveProducts } from "../../src/db/queries";
import { storeQuota } from "../../src/db/quota";
import { products } from "../../src/db/schema";
import { writeSetting } from "../../src/db/settings";
import {
  MAX_PAGES,
  MAX_SEARCHES_PER_RUN,
  opensPages,
  pagesAllowed,
  searchesFor,
  searchesForAll,
} from "../../src/lib/pipeline/allowance";
import { validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { track } from "../helpers/finds";

/** Takes two searches a run. */
const card = validateSpec({
  type: "category",
  title: "Grafikkarte",
  category: "Grafikkarten",
  searchQueries: ["Grafikkarte eins", "Grafikkarte zwei"],
});

const now = new Date("2027-01-05T00:00:00Z");

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
  writeSetting(ctx.db, "schedule", { times: ["06:00"] });
});
afterEach(() => {
  ctx.cleanup();
});

const watch = (...intervals: Parameters<typeof setSearchInterval>[2][]) => {
  for (const interval of intervals) {
    setSearchInterval(ctx.db, track(ctx.db, card), interval);
  }
};

const allowed = (
  trigger: "schedule" | "manual" = "schedule",
  which = selectActiveProducts(ctx.db),
) => pagesAllowed(ctx.db, which, trigger, {}, now);

/** What the provider says is left, until ten days from now. */
const left = (searchesLeft: number, renewsOn: string | null = "2027-01-15") =>
  storeQuota(ctx.db, { searchesLeft, searchesPerMonth: 250, renewsOn });

// ---------------------------------------------------------------------------

describe("the pages a run may open", () => {
  it("are so many for each product while nothing is known to be short", () => {
    watch("daily", "daily");
    expect(allowed()).toBe(2 * MAX_PAGES);

    left(5000);
    expect(allowed()).toBe(2 * MAX_PAGES);
    expect(allowed("manual")).toBe(2 * MAX_PAGES);
  });

  it("are none once somebody has switched it off", () => {
    watch("daily");
    expect(opensPages(ctx.db)).toBe(true);

    writeSetting(ctx.db, "pages", { open: false });

    expect(opensPages(ctx.db)).toBe(false);
    expect(allowed()).toBe(0);
    expect(allowed("manual")).toBe(0);
  });

  it("do not lift a run over what the provider answers within an hour", () => {
    // 23 products take 46 searches, which leaves four.
    watch(...Array.from({ length: 23 }, () => "daily" as const));
    expect(searchesForAll(selectActiveProducts(ctx.db))).toBe(
      MAX_SEARCHES_PER_RUN - 4,
    );
    expect(allowed()).toBe(4);
  });

  it("come after everything that is planned until there are new searches", () => {
    // Ten days at two searches a day are twenty.
    watch("daily");

    left(20);
    expect(allowed()).toBe(0);
    left(15);
    expect(allowed()).toBe(0);
    // Five are spare, and this run is one of ten.
    left(25);
    expect(allowed()).toBe(0);
    left(50);
    expect(allowed()).toBe(3);
  });

  it("are not shared with later runs where somebody asks for this one", () => {
    watch("daily");

    left(25);
    // Two of the five go to the searches that were asked for.
    expect(allowed("manual")).toBe(3);
  });

  it("count on no planned search where every product waits for a click", () => {
    watch("manual", "manual");

    left(9);
    expect(allowed("manual")).toBe(5);
    expect(allowed("manual", selectActiveProducts(ctx.db).slice(0, 1))).toBe(7);
  });

  it("go by a whole month where the provider names no day", () => {
    // Every other day: thirty searches in thirty days.
    watch("every-2-days");

    left(30, null);
    expect(allowed()).toBe(0);
    left(90, null);
    expect(allowed()).toBe(2);
  });

  it("reckon with every time of the day, where a product takes part in it", () => {
    writeSetting(ctx.db, "schedule", { times: ["06:00", "18:00"] });
    watch("every-run");

    // Twenty runs at two searches are forty, and ten are left for twenty runs.
    left(50);
    expect(allowed()).toBe(0);
    left(80);
    expect(allowed()).toBe(2);
  });

  it("are free again on the day the searches are filled up", () => {
    watch("daily");

    left(12, "2027-01-05");
    expect(allowed()).toBe(MAX_PAGES);
  });
});

it("does not stumble over a product that cannot be read", () => {
  watch("daily");
  ctx.db.update(products).set({ specJson: "{ kaputt" }).run();
  watch("daily");
  const [broken, fine] = selectActiveProducts(ctx.db).sort(
    (a, b) => a.id - b.id,
  );

  expect(searchesFor(broken!)).toBe(0);
  expect(searchesFor(fine!)).toBe(2);
  expect(searchesForAll([broken!, fine!])).toBe(2);
});
