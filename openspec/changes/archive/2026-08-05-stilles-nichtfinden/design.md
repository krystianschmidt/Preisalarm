## Context

`runPipeline` processes one product at a time. `runForProduct` returns a full `RunSummary` for that product — searches spent, offers seen, price points, matches, review items, duplicates — and `merge` immediately folds it into the run total. After the loop, the per-product figures do not exist anywhere.

Alongside that, `handleOffer` returns an `OfferOutcome` of four booleans. A rejected offer returns all four false. The `Classification` that caused the rejection is a structured `RejectReason` — one of five rules, each carrying what the rule wanted — and it is dropped at the end of the expression that produced it.

What is stored today: `runs` (one row per run, aggregate counts) and `run_failures` (one row per failure, with the product id, the copied title and the query). Both are read by [app/laeufe/](app/laeufe/) and by the sidebar indicator. There is no per-product record of a run that went fine.

The constraint this operates under: everything here must be a by-product of runs that already happen. No screen may make a provider request, and nothing may spend a search from the ~100-a-month allowance.

## Goals / Non-Goals

**Goals:**

- Distinguish, on the surfaces where a user looks at a product, „has not been searched yet" from „has been searched and matched nothing".
- Make the *reason* nothing matched available in a form that can be counted and grouped, not only read.
- Keep every figure carrying the basis it was drawn from, so a count over three recorded runs is not read as a count over all runs.
- Record the outcome of every product a run **reached**, including the uneventful ones.

**Non-Goals:**

- Diagnosing the cause. „Nothing matched" is a fact about runs; „the specification is too narrow" is a judgement that also depends on the market.
- Proposing or applying a corrected specification, loosening any rule automatically, or alerting on a silent product.
- Any per-offer archive. This records tallies, not the offers themselves — an offer that was rejected is not evidence worth keeping per row, and storing merchant titles indefinitely is a different decision with different consequences.
- Changing what `runs` or `run_failures` mean. A failure and an empty result stay separate facts.

## Decisions

### A new table, not a discriminator on `run_failures`

`run_product_outcomes`: one row per (run, product) for every product a run reached, holding searches spent, offers seen, offers rejected, offers already decided by the user, duplicates skipped, price points written, review items created.

*Alternative rejected:* adding a `kind` column to `run_failures` and writing „no result" rows into it. That table means „something went wrong", and every reader treats a row as evidence of a problem — the `/laeufe` recurrence tally counts rows directly. Adding a second meaning behind a nullable discriminator would silently change what the existing screen reports, and the first person to add a `WHERE kind = ...` clause somewhere and forget it elsewhere would produce a screen that disagrees with itself.

*Invariant protected:* **failures get one row each** so „which product fails every night" is answerable by counting. That property survives only if a row means one thing.

### The row is written when the product finishes, not when it starts

Unlike `runs`, which is written at the *start* so a killed run leaves evidence, a product outcome is written after that product is processed.

*Alternative rejected:* mirroring the run rule and opening a row per product. The reason the run row is written first is that an absent run row is indistinguishable from „the worker never started" — the confusion the table exists to end. There is no equivalent confusion here: the run row already establishes that a run happened, and a product that a run started and did not finish is covered by that run being interrupted. An open per-product row would additionally need its own recovery path at startup, which is a second place the interrupted rule would have to be right.

*Consequence, stated rather than hidden:* the product in flight when a run is interrupted has no outcome row. That is the same shape as **„an interrupted run contributes nothing, not zero"** — it spent work nobody counted.

### A product the budget never reached gets no row

`MAX_SEARCHES_PER_RUN` can end a run before its last products. `RunSummary.unprocessedProductIds` already names them.

*Alternative rejected:* writing a row with zeros and a „not reached" flag. Zeros are exactly the reading to avoid — a product not searched has not „found nothing".

*Consequence:* absence of a row is ambiguous between „not reached", „the run predates this table" and „the product did not exist yet". Therefore **the denominator is never „recorded runs"**; it is „runs with a recorded outcome for this product", and every figure states that. This is the same rule the run-history screen already applies to failure counts, and the reason it applies here too is that this table starts empty on an installation with months of history.

### Rejection reasons are tallied per rule, with only the specification's side of the detail

`run_product_rejections`: (run id, product id, `reason_rule`, `reason_detail`, `count`).

`reason_rule` is one of the five `RejectReason` variants. `reason_detail` carries only the **specification-side** value — the missing token, the attribute key, the required condition — never the offer's side: not the found price, not the merchant, not the offer title.

*Alternative rejected:* a JSON blob of reasons on the outcome row. Groupable only by parsing, which is the defect shape this project has already shipped once (a formatted report parsed back). `review_items` stores `reason_rule` / `reason_detail` as columns for exactly this reason; a second, weaker encoding of the same idea would be the inconsistency that later makes someone pick the wrong one.

*Alternative rejected:* storing the offer-side detail too, so a user could see „rejected at 39,99 €". It would be more informative and it is the wrong trade: cardinality becomes unbounded (every distinct price is a row), the table grows with the market rather than with the specification, and it turns a tally into a partial archive of offers — a different decision, made accidentally.

*Invariant protected:* **the reason is stored structurally, not as German prose**, because prose cannot be grouped or compared. `describeClassification` remains the single place that turns a reason into German.

### A user-rejected offer is counted apart from a filter-rejected one

`handleOffer` returns early when `findDecidedMatch` reports the user rejected this offer. That is not the filter being too narrow — it is the system working as designed, and the user already knows.

*Alternative rejected:* counting both as „rejected". A product where the user has rejected six offers would then read as one that matches nothing, and the suggested response (edit the specification) would be wrong.

### The absent-price branches gain a reason, and `KeyFigure` already has the slot

`KeyFigure` is discriminated (`kind: "price" | "text"`) and its price variant carries a **required** `emptyLabel`, currently the fixed string `"noch nicht gemessen"`. The view model computes which absence applies and supplies the corresponding label; components render what they are given.

*Alternative rejected:* letting the component decide from `price === null` plus a couple of extra props. That is the shape that produced the target-without-unit defect — a component reassembling something the view model had already taken apart.

*Invariant protected:* **view models are built server-side; components render prepared data.** Two screens must not disagree about why a product has no price.

### The states are a discriminated union, not a set of booleans

The view layer gets one value with a `kind`: never searched · searched, no offers returned · offers returned, all rejected · offers awaiting review. A product cannot be two of these, and the union makes „no offers came back" (the queries are the suspect) unable to be confused with „offers came back and none matched" (the constraints are the suspect) — the distinction that decides what a user would change.

*Alternative rejected:* separate nullable counts on the view model, with each screen deciding what to say. That is four screens' worth of chances to phrase the same fact differently.

### Deleting the product deletes its outcomes

Foreign key with `onDelete: "cascade"`, and **no copied title** — deliberately unlike `run_failures`.

*Alternative rejected:* copying the title so the record outlives the product, as failures do. Failures are read on `/laeufe`, a screen about runs, where „which product failed" must survive the deletion that the failures often caused. Outcome rows are read only in a product's own context: the detail screen and the product list. An outcome row without a product has no reader, and keeping it would mean building one.

## Risks / Trade-offs

- **Row growth.** One outcome row per product per run, plus a bounded number of rejection rows. → Bounded by products × runs; a daily run of twenty products is ~7 300 outcome rows a year. Rejection rows are bounded by the *specification's* rules, not by the market, which is the direct consequence of storing only the spec-side detail. No pruning in this change; if it is ever needed, the argument for it should be measured, not guessed.
- **A wrong reason tally reads as authoritative.** A count of „28× Marke" invites editing the brand allowlist. If the tally were wrong — miscounted duplicates, say — the user would change the specification on false evidence. → The tally derives from the same `Classification` value that decided the offer, resolved once, in the place the decision was already made. Counting is not a second judgement.
- **The screens tempt a diagnosis.** Once a screen says „34 Angebote, alle abgelehnt", the next obvious sentence is „Ihre Spezifikation ist zu eng" — which the system cannot know. → Requirements forbid it explicitly, and the copy states what happened and offers the editor without claiming what is wrong.
- **A product that genuinely has no offers on the market looks broken.** Nothing distinguishes „your specification is wrong" from „nobody sells this in winter". → That is precisely why no cause is asserted. The screen reports; the user judges.
- **Only reachable by hand once the seed produces it.** The new states are otherwise unreachable without real credentials. → The seed gains a product that is searched and matches nothing. The last time the seed was extended to reach an unreachable branch, the first walk through it found a real defect.

## Migration Plan

1. Migration adds `run_product_outcomes` and `run_product_rejections`. Additive only; no existing table changes shape, so nothing that reads `runs` or `run_failures` is affected.
2. Existing history gains nothing and is **not** backfilled — there is no source to backfill from, and inventing one is the falsehood the alert-history rules already refuse.
3. Until the first run after the migration, every product's state is „never searched" as far as this table is concerned. The screens' basis line („seit …, über N Läufe") is what keeps that from reading as a claim about the product.

Rollback is dropping the two tables; nothing else depends on them.

## Open Questions

- Whether the product list should sort or filter by „has found nothing", or only display it. Displaying is the smaller claim and the default here; a filter can follow if the display turns out to be missed.
- How many runs the detail screen should aggregate over — all recorded, or a recent window. All recorded is the honest default and needs no threshold; a window would need one, and this project has rejected thresholds picked without data twice already.
