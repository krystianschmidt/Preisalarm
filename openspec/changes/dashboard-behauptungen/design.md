## Context

`buildDashboard(summaries, openReviewCount)` is pure: it takes product summaries and returns KPIs, an attention list, reached targets and a watchlist. `loadDashboard` reads the database and calls it.

The saving figure folds over the summaries and skips a product when `delta?.targetReached !== false`, or when `currentComparisonValue` or `targetAmount` is null. Those two are null in identifiable situations: no threshold on the product (tracked without alerting, a documented state), no price point yet, or every offer's unit unresolved — the last being exactly `awaitingClarification`, which the attention list surfaces by name.

The attention list has three sources: `hasOpenReview`, a risen sparkline that has not reached target, and `awaitingClarification`. Only the first is covered by a test and by a scenario in `product-list-view`.

The requirement itself carries the same completeness claim as the caption: *"the total distance between current prices and targets"*.

## Goals / Non-Goals

**Goals:**

- The saving figure says what it covers, so it cannot read as a portfolio total.
- The three unexercised branches are exercised, aimed at what their failure costs.
- The spec stops asserting completeness the figure does not have.

**Non-Goals:**

- **Changing which products count.** Excluding an incomparable product is correct: there is no gap to a target that does not exist, and no comparable price to subtract. The defect is the label, not the sum.
- **Estimating a gap for excluded products.** A guessed contribution would be worse than an honest omission, and this project has refused that trade three times already.
- **Raising a coverage figure.** The rule added last change forbids testing for that reason, and it applies here: these branches are worth testing because a product silently failing to surface is the dashboard's worst outcome.

## Decisions

### The figure keeps its arithmetic and gains its scope

The KPI reports the sum and how many products it was drawn from.

*Alternative rejected:* counting excluded products as zero. Arithmetically identical, and it would make the exclusion invisible rather than merely unstated — the opposite direction from the fix.

*Alternative also rejected:* dropping the KPI. It answers a real question, and the project's precedent with the search-consumption figure was to qualify rather than remove.

*Protects:* the same rule that made search consumption a floor and the coverage number dated. A figure that presents itself as complete while drawn from a subset is the shape this project has now met three times.

### The exact wording is left to implementation

The proposal says the caption must state its coverage; it does not fix the sentence.

*Reason:* the copy has to fit a KPI card that today shows a label, a value and one short caption line. Whether "aus 3 von 5 Produkten" replaces the caption, joins it, or becomes a second line is a decision better made against the rendered card than in a document. The requirement constrains the claim, not the sentence.

### A product both flagged and excluded is not treated as a special case

No cross-referencing between the attention list and the saving figure.

*Alternative rejected:* excluding `awaitingClarification` products from the count differently, or annotating them in the KPI. It couples two panels that are independent by construction, to describe a coincidence. Once the caption states its coverage, the reader can see that not every product is in the figure; which ones is what the attention list is already for.

### `loadDashboard` gets a test only if it is cheap

It is one query plus a call to the pure function.

*Reason:* the pure function is where every decision lives, and it is directly testable. A test around `loadDashboard` asserts that a `select` returns rows — which every other database test already establishes. If it happens to be two lines given the existing helpers, it is worth having for the wiring; if it needs setup, it is not, and the coverage finding says so instead.

*Protects:* "a module must not be tested for the purpose of raising the figure."

## Risks / Trade-offs

**The caption gets longer and the KPI card is small** → the value stays the headline; the coverage moves into the caption line that already exists. If it does not fit, the caption loses "Differenz zu allen Zielen" rather than gaining a second line — that phrase is the inaccurate part anyway.

**A test could fail against current behaviour** → then the change stops and the defect gets its own, exactly as the previous change established. The saving-figure branch is the likeliest candidate, since nothing has ever run it.

**Naming the coverage invites adding the missing products later** → it should not: the exclusions are individually correct. The finding will record why, so the next reader does not "fix" a sum that is right.

## Migration Plan

No schema, no migration.

1. Tests for the three branches first, against current behaviour — including the saving-figure skip, whose result is expected to be a correct sum under a wrong caption.
2. The caption, once the tests pin what the figure actually covers.
3. Update `docs/findings/test-coverage.md`, which names this module as the next candidate and will need to say what remains.

Rollback is reverting the caption; the tests stand on their own.
