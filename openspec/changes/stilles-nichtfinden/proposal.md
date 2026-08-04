## Why

A product whose specification is too narrow finds nothing, and says nothing about it.

The search succeeds. Offers come back. Every one of them is rejected by the deterministic filter — wrong brand, wrong size, a price outside the plausibility band. `handleOffer` returns an outcome with every flag false, and that is the end of it. No failure is recorded, because nothing failed. No price point is written, because nothing matched. No review item is created, because the filter was certain. The run completes and reports a clean result.

On every screen that product then reads **„noch nicht gemessen"** on the detail page and **„—"** in the product list — exactly what a product created five minutes ago reads. Those two states are as far apart as two states can be: one is waiting for its first run, the other has been searched forty times, has spent forty searches of a ~100-a-month allowance, and will never match anything until somebody edits it. Nothing on any screen distinguishes them, and nothing ever will, because the distinguishing information is discarded.

It is discarded in a specific place. `runPipeline` builds a **complete `RunSummary` per product** — searches spent, offers seen, price points, matches, review items, duplicates — and then `merge` folds it into the run total, after which the per-product figures no longer exist. The data this change needs is already computed. It is thrown away one line later.

This is the failure `run-history` was built to prevent, one level down. That capability exists because a worker with expired credentials keeps starting on schedule, fails everything, and is indistinguishable from a week in which no price moved. The same sentence holds with a smaller subject: a product whose specification matches nothing keeps being searched on schedule, matches nothing, and is indistinguishable from a product whose price simply has not moved. The run history answers *„does the worker work"*. Nothing answers *„does this product work"*.

Two things make it worse than the worker case. The worker failure is loud once you look — the sidebar indicator changes. This one never changes anything. And the worker failure is usually one cause for all products, so noticing it once is noticing it everywhere; a too-narrow specification is per product, so twelve products can be fine while the thirteenth quietly does nothing but spend quota.

## What Changes

- **Each run records, per product, what it did with that product** — searches spent, offers seen, offers rejected, price points written, review items raised — instead of only contributing to a run total. The record is written for every product a run reaches, including the ones that found nothing; that is the entire point.
- **Rejections are counted by reason.** `classifyOffer` already returns a structured reason saying which rule rejected and what it wanted. Aggregated per product per run, that turns „nothing matched" into „nine of twelve rejected on brand, three on size" — the difference between knowing a product is broken and knowing what to change. Prose is not stored; the same structural discipline `review_items.reason_rule` already follows.
- **The product detail screen states why there is no measurement**, rather than showing a figure as absent. „Noch nicht gemessen" becomes one of several distinguishable states: never searched, searched with no offers returned, offers returned and all rejected, offers still awaiting review.
- **The product list distinguishes a product that has found nothing** from one that has not been searched yet. The list is where products are compared, so it is where „this one has produced nothing across six runs" has to be visible without opening it.
- **No claim is made about the present, and no cause is diagnosed.** The records say what happened in past runs. Whether a specification is wrong is a judgement about the market as well as the spec, and the screens must not assert it — the same rule the run-history screen already follows for recurring failures.

Explicitly **not** in scope: suggesting a corrected specification, loosening anything automatically, or alerting on a silent product. Every one of those decides for the user what the records only report.

## Capabilities

### New Capabilities

- `product-run-outcome`: what a run records about each individual product it processed, how a rejection reason is aggregated, and what may and may not be concluded from a product that produced nothing.

### Modified Capabilities

- `search-pipeline`: the per-product summary the pipeline already computes must be retained and reported rather than only merged into the run total, and rejections must be counted by their structured reason.
- `run-history`: the records currently hold one row per *failure*. A product that produced nothing without failing leaves no row at all — the recording rules must cover the outcome of every product a run reached, not only the ones that threw.
- `product-detail-view`: an absent price must state why it is absent, distinguishing never searched from searched-and-nothing-matched.
- `product-list-view`: a product that has found nothing across recorded runs must be distinguishable from one that has not been searched yet.

## Impact

- **Schema and migration:** a new per-product-per-run outcome table, plus its rejection-reason tally. `run_failures` stays as it is — a failure and an empty result are different facts and must not be collapsed into one table with a nullable discriminator.
- **`src/lib/pipeline/run.ts`:** `runForProduct` already returns the needed summary; `merge` currently discards it. The per-offer `OfferOutcome` gains the rejection reason it currently drops.
- **`src/db/`:** schema, migration, writes alongside `runs`/`run_failures`, and reads for the two screens.
- **`src/lib/view/detail.ts` and the product list view:** the absent-price branches gain the reason. `KeyFigure`'s `emptyLabel` already exists for exactly this and currently carries one fixed string.
- **Seed:** a product that is searched and matches nothing, so the new states are reachable by hand — the same argument that made the seed change find a real defect immediately.
- **Search quota:** none. Everything recorded here is a by-product of runs that already happen; nothing added makes a provider request.
