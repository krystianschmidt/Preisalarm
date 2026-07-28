## Why

Every piece of the search-to-alert path exists and is tested in isolation. Searching produces offers, unit resolution says what a price covers, the filter decides whether an offer matches, the persistence layer records price points and deduplicates matches, and the alerting layer decides and delivers. Nothing calls them in order. The system is a set of correct components that has never processed a single product end to end.

That is not merely incomplete — it hides a class of defect the unit tests structurally cannot find. Each component was verified against inputs its own tests constructed. Whether the filter's output shape is actually what the persistence layer needs, whether the resolution the pipeline computes for storage is the same one the filter judged, whether an `uncertain` verdict has anywhere to go — none of that has ever been exercised. **A seam that nobody has walked is a seam nobody has tested.**

Two specific failures the orchestration must prevent:

**One bad product must not end the run.** The concept names per-spec isolation as an invariant precisely because external APIs fail unpredictably. A single malformed specification, an unreachable search provider or one product whose stored spec no longer validates would otherwise silently stop every product after it in the list — and the run would look like it completed.

**Every query costs real money.** The free tier is roughly 100 searches per month, and the showcase specification alone generates three queries. A pipeline that loops without counting is one refactor away from exhausting a month's budget in a single run.

## What Changes

- Add the per-product pipeline: for each active product, run each of its search queries, classify every returned offer, and record what should be recorded.
- Route verdicts to their destinations: `accept` becomes a price point and a match, `reject` is discarded, and **`uncertain` becomes a review item** carrying the reason the filter gave.
- Resolve each offer's price unit **once**, and use that same resolution for both the filter's judgement and the stored bundle count — computing it twice invites the stored value and the judged value disagreeing.
- Store the unresolved reason alongside the bundle count, so the review question is the real one rather than a fixed guess.
- Isolate failures at two levels: one failing query must not abort the product, and one failing product must not abort the run. Report what failed rather than swallowing it.
- Deduplicate review items, so a repeated uncertain offer does not create a new question every run — the same failure mode alert dedup exists to prevent, in a different table.
- Count searches per run and enforce a ceiling, so an accidental loop cannot spend a month's quota.
- Call the alerting layer once per product after its price points are written, not once per offer.
- Take the search function as an argument, so the whole pipeline is testable against a fixture corpus without a key or a network.

Not in scope: the LLM verification step between `uncertain` and the review queue — without it, uncertain offers go straight to review, which is a valid MVP path and simply means more manual answers. The scheduler, the review screen, and the offers-vanished problem are all separate.

## Capabilities

### New Capabilities

- `search-pipeline`: Processing a tracked product end to end. Covers the order of operations, where each verdict is routed, the single-resolution rule, failure isolation at query and product level, review-item creation and deduplication, the search budget, and what a run reports about itself.

### Modified Capabilities

None. The pipeline is the first consumer of `offer-search`, `offer-matching`, `price-unit-resolution`, `data-persistence` and `alerting` together, but changes no requirement of any of them.

## Impact

- **New code**: `src/lib/pipeline/run.ts` and its tests. No new dependencies.
- **Existing code**: unchanged. Every component is consumed as it is — if the seams do not fit, that is a finding this change should surface rather than paper over.
- **Data**: the first writer of `review_items` outside the seed script, and the first non-seed writer of `price_points` and `matches`.
- **Quota**: this is the only component that spends SerpApi searches. The ceiling is enforced here because there is nowhere else to enforce it, and the worker will inherit whatever this change decides.
- **Testing**: the search function is injected, so the suite continues to make no live requests and the whole path can be driven from the existing hand-written offer corpus. That corpus is invented, so a green pipeline test proves the wiring, not the matching quality.
- **Downstream**: the worker becomes a scheduler around this function and nothing more. The review screen gets real entries to display.
- **No API keys required to build or test.** A real run needs `SERPAPI_KEY`; the tests do not.
