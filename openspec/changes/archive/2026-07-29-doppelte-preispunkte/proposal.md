## Why

A product's specification carries several search queries — one per brand is the normal shape. Each query goes to the provider separately, and a well-ranked offer comes back in more than one of them. `handleOffer` runs per offer occurrence and writes a price point every time, so **one offer measured once produces one row per query it appeared in**.

Measured, not inferred. `pnpm review:check` runs the pipeline twice against the real database:

```
Lauf 2 : 0 Frage(n), 3 Preispunkt(e)
```

One offer, one measurement, three rows. The tyre specification has three queries.

`upsertMatch` deduplicates the *match* — the unique index on `(product_id, url)` sees to that. Nothing deduplicates the price point, because appending is exactly what price history is supposed to do.

Two consequences, and it is worth being precise about which they are:

1. **The chart claims a history that does not exist.** `tooFewPoints` is `points.length < 2`. A product whose single offer was seen by three queries has three points, so the chart draws a line and reports enough history — for one instant, at one price. The line is three identical values stacked on the same timestamp.

2. **The run summary reports a number that is not true.** `matchesRecorded` increments per offer occurrence, so it counts three for the one row `upsertMatch` actually wrote. That summary is the only evidence a scheduled run leaves; a count that overstates by the number of queries makes it unreliable for exactly the thing it exists for.

And the table grows by a factor of the query count, every run, forever.

**Three things it does *not* break**, checked rather than assumed — an earlier note of mine claimed otherwise and was wrong:

- **Alert deduplication is unaffected.** `announcementAlreadySpent` walks back to the first point above the threshold and returns true if *any* point in that stretch was alerted. The already-alerted point is still there; duplicates lengthen the walk and do not change the verdict.
- **"Lowest ever" is unaffected** — the minimum of a value repeated three times is that value.
- **The merchant count and the offers table are unaffected** — one is a `Set`, the other a `Map` keyed by URL.

## What Changes

- **An offer is measured once per run**, however many of the product's queries return it. The first occurrence is recorded; later ones in the same run are skipped.
- **A skipped duplicate is reported**, so the phenomenon is visible in the run summary rather than only in the table. Silence is what let this run for ten changes.
- **`matchesRecorded` counts rows written, not offers processed.** The summary stops overstating.
- Offers with no URL are deduplicated within the run by merchant and title. That is a run-scoped heuristic, deliberately weaker than the persistent identity `matches` requires — see the design.

Explicitly **not** in scope:

- **Deduplicating across runs.** Two measurements of the same offer on two days are two measurements; that is the history. The spec already says so and stays true.
- **Cleaning up existing rows.** The only duplicates that exist are in the development database, which `pnpm db:seed` wipes. No real run has ever happened — there is no `SERPAPI_KEY`.
- **A database constraint.** See the design for why this is a run-scoped concern rather than a schema one.

## Capabilities

### Modified Capabilities

- `search-pipeline`: one price point per offer per run, and a run summary whose counts match what was written. The capability currently says an accepted offer "becomes a price point and a match" without saying how many times, and the summary requirement does not say the numbers must be true.
- `data-persistence`: the price-history requirement says price points are append-only and that repeated measurement across runs appends. It is silent on the same offer *within* one run, which is the gap this defect lived in.

## Impact

**Code** — `src/lib/pipeline/run.ts` only. `runPipelineForProduct` tracks what it has already recorded this product-run; `handleOffer` consults it. `RunSummary` gains a duplicate count and `src/worker/runtime.ts` prints it.

**No schema change, no migration.** The rule is about one run, and a run is not a thing the database knows about.

**Tests** — the pipeline suite already drives multi-query specifications with an injected search; the case is one fixture away. `pnpm review:check` is the end-to-end check and its expectation flips from "at least one price point" to "exactly one".

**No API key required** for anything in this change.
