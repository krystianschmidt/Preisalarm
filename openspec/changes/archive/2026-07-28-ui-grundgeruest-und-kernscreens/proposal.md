## Why

Two changes in, the system can fetch offers, decide what an offer's price covers, validate a specification and persist all of it — and none of it is visible. There is no way to look at a tracked product, no way to see a price history, no way to confirm by eye that the seed data is what the design documents describe. Every check so far has been a test assertion.

That is also a correctness problem, not only a comfort one. The domain trap this product is built around — whether a price is per tyre or per set — is exactly the kind of thing that looks right in a unit test and wrong on screen. `512,40 €` next to a target of `480,00 €` reads as sensible; the same number rendered as `51240` or silently shown per-tyre does not, and only a rendered surface makes that obvious.

There is a second, narrower reason to do this now rather than later. `better-sqlite3` is a native module: it cannot run in the Edge runtime and cannot be imported from a client component. Every route and every component boundary in this app has to respect that. Establishing the pattern once, on three screens, is far cheaper than discovering it after eight screens have been written the wrong way.

## What Changes

- Add Next.js (App Router) and Tailwind, completing the project scaffold the first change deliberately deferred.
- Establish the design system from `docs/design_handoff_preisalarm/`: colour tokens, the two typefaces, spacing and radius scale, and the status-badge tokens — as Tailwind theme values, not as inline styles copied from the prototype.
- Add the persistent application shell: a 240 px sidebar with navigation and a worker-status indicator, and a top bar carrying a per-screen title and the always-visible "Neues Produkt" action.
- Add three screens reading real data from SQLite:
  - **Dashboard** — KPI row, an attention list, recently reached targets, and a watchlist snapshot with sparklines.
  - **Produkte** — the watchlist table with status/type filters, text search, sorting, current price, target, delta and sparkline.
  - **Produktdetail** — the price-history chart with a dashed target line and a range selector, current offers, the specification, and the alert configuration.
- Add a presentation layer that converts stored minor units to formatted German currency exactly once, so no raw integer can reach a template.
- Add derived view models (delta to target, target-reached, sparkline series) computed server-side rather than in components.
- Establish and enforce the boundary rules: database access only in server components and route handlers, Node runtime declared, no client component importing anything that reaches `better-sqlite3`.

Not in scope: the AI definition chat (needs the LLM), the review queue and alarms screens (need the pipeline to produce real entries), settings and onboarding. Navigation entries for them exist but do not route anywhere yet. Also out of scope: any write path — this change renders, it does not mutate.

## Capabilities

### New Capabilities

- `ui-shell`: The persistent application frame — sidebar navigation with active-route highlighting, top bar, worker-status indicator, and the design tokens every screen draws on. Also covers the loading, empty and error presentation that each screen is required to have.
- `product-list-view`: The dashboard and watchlist surfaces. Covers the KPI summary, filtering, searching and sorting the tracked products, and the per-product summary row including delta and sparkline.
- `product-detail-view`: The single-product deep view. Covers the price-history chart with its target line and range selection, the current-offers list, the specification display, and the alert configuration display.
- `price-presentation`: Turning stored values into what the user reads. Covers currency formatting, the per-unit versus per-set unit label that must appear wherever a category price is shown, delta calculation against the target, and how an unresolved price unit is presented.

### Modified Capabilities

None. This change reads from `data-persistence` and `product-spec` without changing either.

## Impact

- **New dependencies**: `next`, `react`, `react-dom`, `tailwindcss` and its build chain, and a charting library for the price history. Fonts (Plus Jakarta Sans, JetBrains Mono) must be self-hosted rather than fetched from Google Fonts at runtime, since this is a local-only tool.
- **New code**: the `app/` tree (layout, three routes), a component library under `src/components/`, view-model builders under `src/lib/view/`, and currency/unit formatting under `src/lib/price/`.
- **Runtime constraint**: any route touching the database must declare the Node runtime. This is the change that makes the constraint real rather than theoretical.
- **Existing code**: unchanged. `src/db/` and `src/lib/spec.ts` are consumed as they are.
- **Development workflow**: `pnpm dev` becomes meaningful for the first time. `pnpm db:seed` becomes a prerequisite for a useful first run.
- **Documentation**: CLAUDE.md gains the server/client boundary rule and the screens' current state.
- **No API keys and no SerpApi quota required.** Everything renders from seeded local data.
