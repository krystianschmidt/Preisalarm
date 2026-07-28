> **No API keys and no SerpApi quota are required for any task in this change.** Everything renders from seeded local data. `pnpm db:seed` is the prerequisite for a useful first run.

## 1. Next.js scaffold

- [x] 1.1 Add `next`, `react`, `react-dom` and the Tailwind build chain; pin the Next major version given this project has already hit two Node-20 incompatibilities
- [x] 1.2 Verify the dev server starts on an empty page **before** building anything on top of it, and record anything the install touches outside the project in `docs/system-changes.md`
- [x] 1.3 Add `app/layout.tsx` and a placeholder `app/page.tsx`; confirm `pnpm dev` serves it
- [x] 1.4 Extend `tsconfig.json` for JSX and Next's plugin without loosening `strict`, `noUncheckedIndexedAccess` or `exactOptionalPropertyTypes`
- [x] 1.5 Add the `dev`, `build` and `start` scripts
- [x] 1.6 Confirm `pnpm typecheck` and `pnpm test` still pass after the scaffold lands

## 2. Design tokens

- [x] 2.1 Transcribe the handoff colour palette into the Tailwind theme: indigo `#4f5bd5`, success `#2f9e6e`/`#1d7a52`, amber `#f0b429`/`#9a6a00`, danger `#c0392b`, price-up warm red `#c0563a`, surfaces `#f6f6f3`/`#fbfbfa`/`#fff`, text `#26261f`/`#55554e`/`#8c8c84`, borders `#ececea`/`#f1f1ee`
- [x] 2.2 Self-host Plus Jakarta Sans and JetBrains Mono; wire them as the UI and mono families — no runtime Google Fonts request
- [x] 2.3 Add the radius and shadow scale from the handoff: chips 8–9px, buttons 9–11px, cards 14–16px, card shadow `0 1px 2px rgba(0,0,0,.03)`
- [x] 2.4 Define the five status badge tokens (aktiv, ziel, pausiert, review, definition) with their label and colour pair, in one place
- [x] 2.5 Apply the tabular/mono treatment to prices so columns align
- [x] 2.6 Verify no component carries a literal hex colour — tokens only

## 3. Price presentation

- [x] 3.1 Add `src/lib/price/format.ts`: German currency formatting from stored minor units, comma separator, always two decimals
- [x] 3.2 Implement the unit label: per-item vs. per-set wording derived from the spec's quantity and the threshold basis
- [x] 3.3 Define a `PriceView` value object binding formatted amount, unit label and basis together, so a label cannot be omitted at a call site
- [x] 3.4 Implement the delta calculation against the target, using the threshold's own basis — never a raw offer price
- [x] 3.5 Return no delta and no target-reached state for a product without a threshold
- [x] 3.6 Return an explicit "unresolved" presentation for an offer whose unit resolution was unknown: no price, no delta, no target state
- [x] 3.7 Tests: 51240 → `512,40 €`; 48000 → `480,00 €`; per-unit 124.5 → `124,50 €`
- [x] 3.8 Tests: quantity 4 always yields a unit label; quantity 1 does not require one
- [x] 3.9 Tests: 512.40 vs. target 480 → about +6.8 % and price-increase state; 268.99 vs. 279 → about −3.6 % and target reached
- [x] 3.10 Test that an unresolved offer yields no comparable price, and that a product whose offers are all unresolved reads as awaiting clarification rather than as having no offers

## 4. View models

- [x] 4.1 Add `src/lib/view/product.ts` building a product summary: title, type, status, current price view, target view, delta, sparkline series, last-checked
- [x] 4.2 Derive current price as the newest price point, converting via the resolved bundle count so it sits on the target's basis
- [x] 4.3 Represent a product with no price points as price-unknown rather than zero
- [x] 4.4 Add `src/lib/view/detail.ts`: key figures (best current, target, distance, lowest ever, merchant count), chart series, offers, specification display, alert configuration
- [x] 4.5 Compute the sparkline as an SVG path string in the builder, so table rows need no client-side charting
- [x] 4.6 Add `src/lib/view/dashboard.ts`: active count, reached count, open review count, total distance to targets — the last excluding products already at or below target
- [x] 4.7 Tests for every builder against a seeded temporary database, asserting the figures the dashboard and watchlist scenarios specify
- [x] 4.8 Test that a product with a total-scope target and four-item offers produces chart values and a target line on the same basis

## 5. Application shell

- [x] 5.1 Build the 240px sidebar: product name, nav entries for Dashboard, Produkte, Review, Alarme, divider, Einstellungen
- [x] 5.2 Mark the active route; keep Produkte active while a product detail is open
- [x] 5.3 Mark Review, Alarme and Einstellungen as unavailable so they are visibly distinct and do not navigate to missing routes
- [x] 5.4 Build the top bar: per-screen title and subtitle, plus the always-present "Neues Produkt" action (inert for now, and honest about it)
- [x] 5.5 Build the worker status indicator stating that automatic search is inactive — **no fabricated "Zuletzt 14:32"**
- [x] 5.6 Add shared skeleton, empty-state and inline-error components matching the handoff
- [x] 5.7 Declare the Node runtime on every route that reads the database
- [x] 5.8 Keep client components in a clearly separated location, receiving only serializable props

## 6. Dashboard

- [x] 6.1 Build the four KPI cards from the dashboard view model, each linking onward to the relevant surface
- [x] 6.2 Build the attention list from open review items and products whose price moved away from target, stating the reason per row
- [x] 6.3 Present an empty attention list as a positive state
- [x] 6.4 Build the recently-reached-targets section
- [x] 6.5 Build the watchlist snapshot with sparkline, price and delta per row
- [x] 6.6 Implement the loading skeleton, the first-use empty state with its call to action, and the inline error state
- [x] 6.7 Verify against the seeded database that the counts match what is stored

## 7. Produkte

- [x] 7.1 Build the table with the specified columns: product, status, current, target, delta, sparkline, last checked
- [x] 7.2 Tint the target-reached row and mute the paused row so they are distinguishable at a glance
- [x] 7.3 Show price-unknown for a product with no recorded price, and omit its sparkline
- [x] 7.4 Build the filter bar: search field, status chips, type chips
- [x] 7.5 Hold filter, search and sort state in URL search parameters, applied server-side
- [x] 7.6 Ensure filters compose — applying one keeps the others
- [x] 7.7 Implement sorting, including by size of distance to target
- [x] 7.8 Distinguish the filtered-empty state (with a reset action) from the no-products-at-all state
- [x] 7.9 Apply the unit label to every price in the table

## 8. Produktdetail

- [x] 8.1 Build the header: title, type badge, status badge, and the five key figures
- [x] 8.2 Show key figures as unknown rather than zero when no price points exist
- [x] 8.3 Build the price history chart with Recharts, plotting stored points only — **no generated data**
- [x] 8.4 Draw the target as a dashed horizontal reference line, omitted when the product has no threshold
- [x] 8.5 Ensure plotted values sit on the same basis as the target line
- [x] 8.6 Implement the range selector (7 / 30 / 90 days / max) as a client component receiving serializable series data
- [x] 8.7 Handle fewer than two points with an explanatory message rather than an empty plot
- [x] 8.8 Handle a selected range containing no points, keeping the full history reachable
- [x] 8.9 Build the current offers list: merchant, published title, price, unit, match state, last seen, external link opening in a new context
- [x] 8.10 Mark an unresolved offer as needing review, with no comparable price or delta
- [x] 8.11 Handle a product with no current offers
- [x] 8.12 Build the specification card from the stored spec, showing category fields only for category products
- [x] 8.13 Build the alert configuration as read-only — no controls that appear editable and silently discard changes
- [x] 8.14 Handle an unknown product identifier with a not-found state offering a way back to the list

## 9. Boundary verification

- [x] 9.1 Confirm no client component imports a module that reaches `better-sqlite3`
- [x] 9.2 Confirm every database-reading route declares the Node runtime
- [x] 9.3 Confirm `pnpm build` succeeds — a boundary violation usually surfaces here rather than in dev
- [x] 9.4 Confirm no raw stored integer amount reaches a template: conversion happens only in view-model builders

## 10. Close out

- [x] 10.1 Run the app against the seeded database and verify by eye: prices read as `512,40 €`, category prices carry a unit label, the paused product looks paused, the Sony product reads as target reached
- [x] 10.2 Verify the empty states by running against a migrated but unseeded database
- [x] 10.3 Confirm `pnpm test` and `pnpm typecheck` pass
- [x] 10.4 Update `CLAUDE.md`: the server/client boundary rule, which screens exist, and that `pnpm db:seed` is the prerequisite for a useful `pnpm dev`
- [x] 10.5 Run `openspec validate ui-grundgeruest-und-kernscreens --type change --strict` and resolve any findings
