import { renderToStaticMarkup } from "react-dom/server";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({
  open: null as (() => unknown) | null,
}));

vi.mock(import("@/db/index"), async (importOriginal) => ({
  ...(await importOriginal()),
  getDb: () => boundary.open!() as never,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ refresh: () => {} }),
}));

import { AppShell } from "../../src/components/shell/AppShell";
import { reviewItems } from "../../src/db/schema";
import { seed } from "../../src/db/seed";
import { loadDashboard } from "../../src/lib/view/dashboard";
import { loadReviewQueue } from "../../src/lib/view/review";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { normalizeSpaces } from "../helpers/text";

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
  boundary.open = () => ctx.db;
  seed(ctx.db);
});
afterEach(() => ctx.cleanup());

/** What stands on the navigation entry, read the way it is read out. */
function reviewEntry(): string {
  const html = renderToStaticMarkup(AppShell({ children: "Die Seite" }));
  expect(html).toContain("Die Seite");

  const link = /<a[^>]*href="\/review"[^>]*>(.*?)<\/a>/.exec(html);
  return normalizeSpaces(
    (link?.[1] ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " "),
  ).trim();
}

describe("the review entry in the sidebar", () => {
  it("says how many questions wait, like the queue and the dashboard", () => {
    const { openCount } = loadReviewQueue(ctx.db);

    expect(openCount).toBeGreaterThan(1);
    expect(reviewEntry()).toBe(`Review ${openCount} offen`);
    expect(loadDashboard(ctx.db).kpis[2]?.value).toBe(String(openCount));
  });

  it("carries no number when nothing waits", () => {
    ctx.db
      .update(reviewItems)
      .set({ status: "resolved", decision: "rejected" })
      .run();

    expect(reviewEntry()).toBe("Review");
  });

  it("claims nothing when the database cannot be opened", () => {
    boundary.open = () => {
      throw new Error("Fester Datenbank-Testfehler");
    };

    expect(reviewEntry()).toBe("Review");
    expect(renderToStaticMarkup(AppShell({ children: null }))).toContain(
      "Status unbekannt",
    );
  });
});
