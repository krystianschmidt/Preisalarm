## Context

`price_points` is append-only and read in exactly three places in production code: [src/lib/alert/run.ts:46](../../../src/lib/alert/run.ts#L46), [src/lib/view/detail.ts:352](../../../src/lib/view/detail.ts#L352) and [src/lib/view/product.ts:283](../../../src/lib/view/product.ts#L283). Each does `select().from(pricePoints).where(eq(productId, …))` and hands the rows to `comparisonValueOf`. Everything a screen says about a price — current, lowest, delta, sparkline, chart, merchant count, and every dashboard aggregate built on top — descends from those three reads.

Two other tables reference a price point, and they reference it differently on purpose. `alerts.price_point_id` is `NOT NULL` with `ON DELETE CASCADE`: an alert cannot exist without the measurement it announced, and deleting that measurement deletes the alert. `review_items.price_point_id` is nullable with **no** `ON DELETE` clause, because SQLite cannot add one through `ALTER TABLE` — declaring one would describe a constraint the migration does not create — so the undo path clears the column before deleting the row.

The only existing deletion is that undo path. It exists because an answer the user gave can be taken back, and the price point it wrote goes with it. Nothing covers a measurement the filter admitted on its own.

## Goals / Non-Goals

**Goals:**

- Let a user withdraw a wrong measurement from every figure derived from history, without destroying the record that it was measured.
- Keep the alert history intact and truthful, including for an alert sent on a measurement later disregarded.
- Make it one rule in one place, so no reader disagrees with another about what a product costs.
- Keep the judgement reversible, and reversible from where its consequence is visible.

**Non-Goals:**

- Editing a recorded price. A measurement is what a merchant published; correcting the number would invent a different observation.
- Suppressing an offer in future runs as a *consequence* of a correction. It is a decision of its own; see "Excluding the offer is a second action".
- Automatic detection of implausible measurements. The plausibility band is uncalibrated (`MIN_PLAUSIBLE_FACTOR` 0.15, `MAX_PLAUSIBLE_FACTOR` 5 are guesses), and a rule that quietly dropped measurements would be this same defect one level up.
- Bulk correction. If it turns out to be needed, that is evidence about the filter and should be answered there.

## Decisions

### The row is marked, not removed

A nullable `disregarded_at` plus a structured reason on `price_points`. Readers filter; nothing is deleted.

*Alternative rejected:* deleting the row, matching the existing undo path. The schema forbids it in the case that matters most: `alerts.price_point_id` cascades, so deleting a measurement that triggered an alert deletes the alert record — on a screen whose stated premise is that entries are immutable and are never reconstructed from today's data. It would also inherit the `review_items` hazard, where the referencing column must be cleared first or the write fails.

*Alternative rejected:* deleting the price point and copying what the alert needs onto the alert row first. The alert already stores its full comparison for exactly this kind of reason — but it would still lose the measurement's own identity, and the screen would show an alert about an offer that, as far as the database is concerned, was never seen.

*Invariant protected:* **price points are append-only**, and **an alert entry reads nothing from the current specification except the title**. Both survive marking; neither survives deletion.

### The reason is a closed set, not free text

Four values: wrong product · wrong quantity or unit · price implausible · other.

*Alternative rejected:* a free-text note. It is more expressive and it is the wrong trade here. A stored string is displayed and kept indefinitely, so it needs redaction handling it would otherwise not need; and prose cannot be grouped, which is the property that makes this data worth anything later. „Fourteen measurements disregarded as wrong quantity" is a finding about `src/lib/price/unit.ts`. Fourteen sentences are not.

*Invariant protected:* **the reason is stored structurally, not as German prose** — the same rule `review_items.reason_rule` and `run_product_rejections.reason_rule` already follow.

### One filtered read, shared by all three call sites

A single `selectPriceHistory(db, productId)` in `src/db/queries.ts` that all three sites call, returning only measurements not disregarded.

*Alternative rejected:* adding `and(isNull(pricePoints.disregardedAt))` at each of the three sites. Three is a small number today and the wrong number to design for: the fourth reader is the one that forgets, and the failure is silent — a screen that keeps counting a withdrawn measurement while its neighbour does not. This is the same argument that put view models in `src/lib/view/` rather than in components.

*Alternative considered and kept in reserve:* a database view. It would make the filtering unavoidable rather than merely shared, but Drizzle's typing for views is more friction than the shared function is worth at three call sites, and a view is invisible in the schema file people actually read.

### Alerting reads the filtered history, and never un-sends

`decideAlert` walks history back to the first point above the threshold; that walk uses the filtered sequence.

*Alternative rejected:* leaving alerting on the raw history so past decisions stay reproducible. It would mean a withdrawn measurement continues to suppress alerts — the dedup rule would keep finding an already-alerted point in a run the user has disowned, and the product would stay silent for a reason no screen shows.

**A sent alert is never revoked.** The row stays, its recorded comparison stays, and the entry gains a note that the measurement it referred to was afterwards disregarded. A push has already arrived; the history's job is to say what happened, not what should have.

### Disregarding one measurement is not rejecting the offer

The two are stored in different places and mean different things: this marks one row in `price_points`; a standing rejection is `matches.decision = "rejected"`, which `handleOffer` consults before classifying.

*Alternative rejected:* writing a rejected match as well, so the offer stops coming back. Convenient, and it would silently convert "this reading was wrong" into "never show me this seller again" — a much larger claim, made on the user's behalf, and one that hides offers with no visible trace. The UI may *offer* the standing rejection as a separate action; it must not perform it.

### Excluding the offer is a second action, beside the first

Of the first 22 real offers the filter accepted for a pair of headphones, the cheapest was evidently a used device: its title promises new ear pads ("Ohrpolster NEU"), which nobody writes about a new one. The rules are not wrong to accept it — nothing in the title or in the marketplace's own marking says "used" — and they will accept it tomorrow. Withdrawing its measurement lasted until the next run, and because a withdrawn measurement no longer counts as announced, the same price went out as an alert again.

So the row offers both, and says of each what the next run will do with it. Excluding writes the standing rejection (`matches.decision = "rejected"`) that already outranks the filter, and withdraws every measurement of the offer, marked with `offer-excluded` in place of a reason. That mark is what the way back goes by: it reinstates what the exclusion withdrew, and a reading that was withdrawn on its own before stays withdrawn, for the reason given then.

The way back leaves an acceptance on record rather than no decision. Whoever lets an offer count again has just looked at it, which is what an acceptance says.

*Alternative rejected:* letting the reason "Falsches Produkt" exclude the offer. It is the conversion the previous decision rules out, and a page can show the wrong product for a day.

*Alternative rejected:* deriving the exclusion from the marked measurements, without a decision in `matches`. The pipeline would then have two places to ask whether the user has said no.

**It outlasts a change to the specification.** Every other decision is discarded then, because a rejection that is kept hides an offer the user has just asked to see, on no screen at all. An excluded offer is listed as excluded, with the way back beside it. Discarded with the rest, the exclusion was still shown there while the next run measured the offer and announced it again. The price is that a loosened specification does not bring the offer back on its own; the editor says so before saving.

**The offer is recognised by its number, not by its address.** Google's address contains the search it was found with and the product the offer is filed under. Of 38 offers found again an hour later, two had been filed elsewhere. See `src/lib/offer-key.ts`.

### The action lives on the offer row, and states what it moves

The detail screen's offer list is built from price points, so a wrong measurement is already visible there as a row. The action sits on that row and names the figures that will change.

*Alternative rejected:* a confirmation dialog. Confirmation is for irreversible consequences — deletion is confirmed, pausing gets an undo toast. This is reversible, so it gets the toast, and adding a dialog would train people to dismiss dialogs. Reversal is additionally available from the disregarded row itself, because a toast is gone by the time somebody notices the chart changed.

## Risks / Trade-offs

- **A reader that misses the filter.** The whole change is worthless if one surface keeps counting a withdrawn measurement — and worse than worthless, because two screens then disagree about a price. → One shared function, all three sites converted in the same change, and a test that asserts every derived figure moves together for one disregarded point.
- **The offer list is built from price points, so disregarding hides the offer from the very screen it was withdrawn on.** If it vanished silently, the action would look like it deleted something. → Disregarded measurements stay visible in the offer list, marked, with the reversal on them.
- **A product whose only measurement is disregarded looks unmeasured.** That state now has a name — `never-searched` versus `no-offers` versus `all-rejected` — and none of them fits. → It reads as the fifth case: measured, and the measurement withdrawn. Straightforward to add because the absence is already a discriminated union.
- **Backfill of the alert note.** Old alerts have no note and must not gain one retroactively. → The note is derived from the referenced price point's own mark, so it is true whenever it appears and absent when it does not.
- **A user disregarding an inconvenient real price.** Nothing prevents it, and nothing should — it is their record. → The mark is visible, dated and reversible rather than hidden, which is the honest version of not preventing it.

## Migration Plan

1. Additive migration: `disregarded_at` (nullable timestamp) and `disregarded_reason` (nullable text) on `price_points`. Every existing row keeps a null mark and is therefore counted exactly as before.
2. No backfill of any kind, and none is possible: nothing recorded which past measurements were wrong.
3. Rollback is dropping the two columns; readers treat a missing mark as "counted", which is the pre-change behaviour.

## Open Questions

- Whether the detail screen should show a count of disregarded measurements when there are several, or only mark the rows. Marking is the smaller claim and the default; a count invites a judgement about the filter that one product cannot support.
- Whether the reason should reach the run records, so "how often is a measurement withdrawn as wrong quantity" becomes answerable across products. That is the shape `run_product_rejections` already has and would be the natural second step — deliberately not in this change, because it needs the first one to have produced data.
