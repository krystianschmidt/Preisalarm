> **No API key needed to build or test.** The search function is injected, so the whole path runs against the existing hand-written offer corpus. A real run needs `SERPAPI_KEY`.
>
> **This is where the seams get walked for the first time.** Every component was verified against inputs its own tests built. If two of them do not actually fit, that is a finding to report — not something to bridge with a quiet adapter, which is how a bad seam becomes permanent.

## 1. Shape

- [x] 1.1 Add `src/lib/pipeline/run.ts` with `runPipelineForProduct(db, product, deps)` and `runPipeline(db, deps)` over all active products
- [x] 1.2 Take the search function as an injected dependency — the pipeline is the only component that spends quota, so its tests must be unable to spend any
- [x] 1.3 Define a run summary type: searches used, offers seen, price points, matches and review items created, and the failures
- [x] 1.4 Select only active products; a paused product must consume no search

## 2. The offer loop

- [x] 2.1 Resolve each offer's price unit **once**, at the top of the loop
- [x] 2.2 Pass that same resolution to `classifyOffer` and use it for what is stored — never resolve twice
- [x] 2.3 Route `accept` to a price point plus `upsertMatch`
- [x] 2.4 Store the resolved bundle count on the price point, so it is the one the classification actually used
- [x] 2.5 Route `reject` to nothing at all
- [x] 2.6 Route `uncertain` to a review item carrying the classification's reason, and write **no** price point — an uncertain price is not comparable, and storing it would put an uninterpretable number where the chart and the alert read
- [x] 2.7 Store the unresolved reason on the price point when one is written for an unresolved unit, so the review question is the real one — **this case cannot occur: the filter escalates an unresolved unit before it can be accepted, so no price point this pipeline writes ever carries one. Written as `null` with the reasoning in a comment rather than as unreachable code**
- [x] 2.8 Skip the match record for an offer with no URL — the table has no stable identity for it

## 3. Review items

- [x] 3.1 Build the review question from the structured classification reason via `describeClassification`, not from a hand-written string
- [x] 3.2 Store the candidate offer as JSON so the screen can show what was found
- [x] 3.3 Do not create a second review item for an offer that already has an open one
- [x] 3.4 Allow a new item when the earlier one was resolved
- [x] 3.5 Give different offers of the same product their own items
- [x] 3.6 Note in the module that dedup identity is the offer URL, inheriting the same stability question already recorded for `matches`

## 4. Failure isolation

- [x] 4.1 Wrap each query so one failure leaves the product's remaining queries running
- [x] 4.2 Wrap each product so one failure leaves the run's remaining products running
- [x] 4.3 Treat a stored specification that no longer validates as a product-level failure, not a crash
- [x] 4.4 Collect failures into the summary rather than throwing — a background run has nobody watching, and a thrown error is indistinguishable from a run with nothing to do
- [x] 4.5 Record which product and which query failed, and why

## 5. Search budget

- [x] 5.1 Count searches across the whole run, not per product — twelve products at three queries each is over a third of the monthly allowance while every product behaves correctly
- [x] 5.2 Stop issuing searches at the ceiling
- [x] 5.3 State in the summary that the budget was exhausted and which products went unprocessed, so a truncated run is never mistaken for a complete one
- [x] 5.4 Put the ceiling in a named constant with a comment that it is a safety net against loops, not a budget policy

## 6. Alerting

- [x] 6.1 Call `runAlertForProduct` once per product, after that product's price points are written
- [x] 6.2 Call it even when no price point was written — it will simply find nothing owed
- [x] 6.3 Do not call it per offer: dedup is defined per product, and per-offer calls would evaluate an incomplete picture

## 7. Tests

- [x] 7.1 Build a fake search function returning entries from `fixtures/offers/`, so the whole path is driven by the existing corpus
- [x] 7.2 End-to-end: a product whose offers include accepted, rejected and uncertain ones produces exactly the expected price points, matches and review items
- [x] 7.3 Test that a rejected offer leaves no trace in any table
- [x] 7.4 Test that an uncertain offer produces a review item and no price point
- [x] 7.5 Test that the stored bundle count equals the one the classification used
- [x] 7.6 Test that a repeated uncertain offer creates no second review item
- [x] 7.7 Test that a resolved review item does not block a new one
- [x] 7.8 Test that one failing query leaves the other queries running
- [x] 7.9 Test that one failing product leaves the other products running
- [x] 7.10 Test that an invalid stored specification is a product-level failure
- [x] 7.11 Test that the run stops at the ceiling and says so
- [x] 7.12 Test that a paused product consumes no search
- [x] 7.13 Test that alerting is evaluated once per product, not once per offer
- [x] 7.14 Test that a run finding nothing is distinguishable from a run that failed
- [x] 7.15 Confirm the suite still issues zero live requests

## 8. Close out

- [x] 8.1 Run `pnpm verify`
- [x] 8.2 Report any seam that did not fit, and what was done about it — **all seams fit. No adapter was needed, the pipeline typechecked on the first attempt and all 21 tests passed on the first run** — an adapter added quietly is how a bad seam becomes permanent
- [x] 8.3 Update `CLAUDE.md`: the pipeline exists, `uncertain` becomes a review item, resolution happens once, the budget lives here
- [x] 8.4 Add the pipeline to the list in `docs/findings/serpapi-response.md` of things to replay against the first real capture — especially the uncertain rate, which decides how big the review queue actually gets
- [x] 8.5 Run `openspec validate such-pipeline --type change --strict`
