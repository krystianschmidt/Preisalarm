import { renderToStaticMarkup } from "react-dom/server";

import { beforeEach, describe, expect, it, vi } from "vitest";

import AlarmePage from "../../app/alarme/page";
import LaeufePage from "../../app/laeufe/page";
import ProduktePage from "../../app/produkte/page";
import ReviewPage from "../../app/review/page";

const loadBoundary = vi.hoisted(() => ({ fails: false }));
const FAILURE_MESSAGE = "Fester Datenbank-Testfehler";

vi.mock("@/db/index", () => ({
  getDb: () => {
    if (loadBoundary.fails) throw new Error(FAILURE_MESSAGE);
    return {};
  },
}));

vi.mock("@/lib/view/product", () => ({
  loadProductSummaries: () => [],
}));

vi.mock("@/lib/view/search", () => ({
  loadSearchOfAll: () => ({
    state: "idle",
    answer: null,
    unavailable: null,
    cost: { from: 0, to: 0 },
    left: null,
  }),
}));

vi.mock("@/lib/view/review", () => ({
  loadReviewQueue: () => ({
    products: [],
    cleared: [],
    answered: [],
    openCount: 0,
  }),
}));

vi.mock("@/lib/view/alerts", () => ({
  loadAlertHistory: () => [],
}));

vi.mock("@/lib/view/runs", () => ({
  loadRunHistory: () => ({
    runs: [],
    recurring: [],
    basis: { runsRecorded: 0, since: null },
  }),
}));

// The real filter reads Next navigation context. A marker is enough here: it
// proves the collection control is present after a successful read and absent
// when the database boundary failed.
vi.mock("@/components/produkte/FilterBar", () => ({
  FilterBar: () => "Filterleiste",
}));

vi.mock("@/components/review/AnsweredList", () => ({
  AnsweredList: ({ items }: { items: unknown[] }) =>
    items.length === 0 ? null : "Bereits beantwortet",
}));

async function renderProducts(): Promise<string> {
  return renderToStaticMarkup(
    await ProduktePage({ searchParams: Promise.resolve({}) }),
  );
}

const pages = [
  {
    name: "products",
    render: renderProducts,
    emptyMarkers: ["0 beobachtet", "Filterleiste", "Noch keine Produkte"],
  },
  {
    name: "review",
    render: async () => renderToStaticMarkup(await ReviewPage()),
    emptyMarkers: ["0 offen", "Alles geprüft"],
  },
  {
    name: "alerts",
    render: async () => renderToStaticMarkup(await AlarmePage()),
    emptyMarkers: ["0 gemeldet", "Noch nichts gemeldet"],
  },
  {
    name: "runs",
    render: async () => renderToStaticMarkup(await LaeufePage()),
    emptyMarkers: ["Nichts aufgezeichnet", "Noch kein Suchlauf aufgezeichnet"],
  },
] as const;

beforeEach(() => {
  loadBoundary.fails = false;
});

describe.each(pages)("$name page load states", ({ render, emptyMarkers }) => {
  it("keeps its genuine empty state after a successful read", async () => {
    const html = await render();

    expect(html).not.toContain("Daten konnten nicht geladen werden");
    for (const marker of emptyMarkers) expect(html).toContain(marker);
  });

  it("renders a failed read without empty claims or derived counts", async () => {
    loadBoundary.fails = true;

    const html = await render();

    expect(html).toContain("Daten nicht geladen");
    expect(html).toContain("Daten konnten nicht geladen werden");
    expect(html).toContain(FAILURE_MESSAGE);
    for (const marker of emptyMarkers) expect(html).not.toContain(marker);
  });
});

it("does not render collection-only controls on failed reads", async () => {
  loadBoundary.fails = true;

  expect(await renderProducts()).not.toContain("Filterleiste");
  expect(renderToStaticMarkup(await ReviewPage())).not.toContain(
    "Bereits beantwortet",
  );
  expect(renderToStaticMarkup(await LaeufePage())).not.toContain(
    "Fehler je Produkt",
  );
});
