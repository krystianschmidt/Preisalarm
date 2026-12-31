## Why

A wrong price point cannot be taken back, and it is the deterministic filter — not the user — that writes almost all of them.

There is exactly one code path that removes a price point: [src/db/mutations.ts:575](../../../src/db/mutations.ts#L575), reached only by undoing a review answer. That covers offers the filter escalated and the user confirmed. It does not cover the ordinary case: an offer the filter classified `accept`, whose price point was written without anybody being asked.

The filter is deliberate about its uncertainty and escalates what it cannot decide, but `accept` is still a judgement made from a merchant's title against a price-plausibility band that **has never been calibrated against real data** — `MIN_PLAUSIBLE_FACTOR` 0.15 and `MAX_PLAUSIBLE_FACTOR` 5 are documented guesses. A single-tyre listing read as a set of four, an accessory that matched every token, a refurbished item nobody marked: each becomes a permanent number.

What that number then does:

- **The chart plots it forever.** A 39 € reading in a 450 € product's history rescales the axis and flattens every real movement into a line at the top.
- **„Tiefstpreis" reads it as the best price ever seen** — the one key figure whose whole job is to remember an extreme, so a wrong extreme is exactly what it is worst at forgetting.
- **It can fire an alert.** A push cannot be withdrawn, and the alert's own record then carries a comparison against a measurement that was never real.
- **A specification edit does not clear it.** `updateSpec` deletes the product's `matches` so every offer is judged again — which is right — but the price point that the old, looser specification admitted stays exactly where it was. The constraint is applied to the future and not to the record it already produced.

The user can see the offer on the detail screen, can see that it is wrong, and has nothing to do about it but delete the product and lose the history that was correct.

**Deleting the row is not the fix, and the schema says so.** `alerts.price_point_id` is `NOT NULL` with `ON DELETE CASCADE`: deleting a price point that triggered an alert deletes the alert record with it. That record is the only evidence a notification was sent, on a screen whose entire premise is that entries are immutable and never reconstructed. `review_items.price_point_id` has no `ON DELETE` clause at all — deliberately, because SQLite cannot add one via `ALTER TABLE` — so anything deleting a referenced price point has to remember to clear that column first or the write fails.

A measurement that happened is a fact. "This is not my product" is a judgement about that fact. Deleting conflates the two, and this project has already drawn that distinction twice: an interrupted run contributes *nothing* rather than zero, and a product a run never reached gets *no record* rather than a row of zeros.

## What Changes

- **A price point can be disregarded**, not deleted. A marked point stays in the table with who marked it and when; every reader that computes a price, a delta, an extreme or a chart point skips it. The row survives, so an alert that referenced it still has its referent and the alert history stays intact.
- **Disregarding is reversible**, and the reversal is offered where the state is visible — not only in a toast. A judgement about a measurement is exactly the kind of thing to be wrong about.
- **Every derived figure agrees.** Current price, lowest price, delta, sparkline, chart, merchant count, dashboard aggregates and the alerting decision all read the same filtered history. A figure that quietly kept counting a disregarded point would be worse than not offering the action.
- **The alert history is not rewritten.** An alert sent on a measurement later disregarded keeps its entry and its recorded comparison, and gains a note that the measurement it referred to was afterwards disregarded. It was sent; that is a past fact and stays one.
- **Future runs may re-measure the same offer.** Disregarding one measurement is not a standing rejection of the offer — that is what the review queue's `rejected` decision already is, and it belongs to the user's own decisions rather than to a correction of the record. The two MUST stay distinguishable.
- **The offer itself can be excluded**, as a second action beside the first. Added after the first real answers: the review queue only ever asks about offers the filter was unsure of, so a used device the filter took for a new one could be withdrawn for a day and never turned down. Each run measured it again, and announced it again.
- **The action states its consequence before it is taken**, because the figures it moves are the ones the screen is showing at that moment.

Explicitly **not** in scope: editing a recorded price, deleting price points, or any automatic detection of implausible measurements. The last is tempting and wrong for now: the plausibility band is uncalibrated, and a rule that quietly drops measurements would be the same defect one level up.

## Capabilities

### New Capabilities

- `measurement-correction`: what it means to disregard a recorded measurement, what such a record must keep, how the judgement is reversed, and what may not be rewritten along with it.

### Modified Capabilities

- `data-persistence`: price history is append-only, and stays so — a disregarded point is marked, never removed. The storage rules must say what a mark carries and that no reader may treat absence of the mark as approval.
- `product-detail-view`: the offer list must let a measurement be disregarded and show which are, and every key figure and chart point must be computed from the remaining history.
- `product-mutation`: a new mutation with the same server-action rules as the others — returns a result rather than throwing, transactional, reversible.
- `alerting`: the dedup decision walks price history, so it must read the filtered history. An alert already sent is never revoked.
- `alert-history-view`: an entry whose measurement was later disregarded says so, and is neither hidden nor recomputed.

## Impact

- **Schema and migration:** a nullable `disregarded_at` on `price_points`, plus a short stored reason. Additive; no existing column changes meaning.
- **`src/lib/price/stored.ts` and every view model:** one filtering rule, applied where history is read, rather than at each call site. This is the main risk in the change — a reader that misses it disagrees with the others about what a product costs.
- **`src/lib/alert/decide.ts`:** the history walk must use the same filtered sequence.
- **`src/db/mutations.ts` and [app/produkte/actions.ts](../../../app/produkte/actions.ts):** the new mutation and its reversal.
- **`src/components/detail/`:** the offer row's action and the disregarded presentation.
- **Seed:** a disregarded measurement, and one whose alert refers to it, so both branches are reachable by hand.
- **Search quota:** none. Nothing here makes a provider request.
