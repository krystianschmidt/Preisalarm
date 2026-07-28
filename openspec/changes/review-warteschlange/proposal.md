## Why

The system asks questions nobody can answer.

The pipeline classifies an ambiguous offer as `uncertain` and writes a `review_item` — the invariant "on doubt, ask, never decide silently" is honoured on the writing side. The dashboard then renders a KPI reading **"Offene Reviews · Prüfung nötig"** and links to `/produkte?status=review`. At the end of that link there is nothing that resolves anything: `src/db/mutations.ts` offers `setStatus`, `setAlertsEnabled`, `updateThreshold` and `deleteProduct`, and no more. The queue only fills.

That is the interface convention "a control is either absent or it works" broken by the shell itself, and it gets worse the longer the worker runs.

Three consequences make this more than a missing screen:

1. **An uncertain offer writes no price point.** That is correct — an uncertain price is not comparable. But it means a genuine match that happened to be ambiguous leaves *no trace at all* in the price history. If confirming it does not then record the price, the answer is decorative and the user has done the system's work for nothing.

2. **A resolved question comes straight back.** Deduplication (`hasOpenReviewFor`) matches the offer URL among **open** items only. Resolve one, and the next run finds no open item for that URL and asks again. Daily. The review queue becomes the thing the user abandons — exactly the failure `alerts` deduplication exists to prevent, one table over.

3. **One of the three questions cannot be answered per offer at all.** `not-discriminating` means the *specification* is too vague to decide anything; every offer of that product raises it. Answering offer by offer is a treadmill that never ends, because nothing about the product changed.

The concept's own words for the review queue are that an answer should ideally amend the spec permanently, "so the same case is decided deterministically next time". Without that, this change would build a queue that regenerates itself.

## What Changes

- A **review screen** listing open questions with the offer they concern: title, merchant, price as published, and the question the classification produced.
- **Resolving an item** by confirming or rejecting the offer. Confirmation records the price point that was withheld, so a confirmed offer enters the price history rather than being merely acknowledged.
- **The answer is stored**, not just the status flag. Which decision, when, and against which structured reason — a `resolved` boolean cannot tell a confirmation from a rejection, and the difference is what later runs need.
- **The structured reason is persisted** alongside the German question text. The question is prose for a human; deciding whether a later question is "the same one" needs the machine-readable reason. This is the identical mistake the audit already found and fixed once, where a hardcoded reason string stood in for the real value.
- **A resolved decision suppresses its own repetition.** A confirmed or rejected offer is not re-asked for the same reason on the next run.
- **Where an answer generalises, it amends the specification** — a confirmation that hinges on a token in the title can add it to `matchRules.mustInclude`, so the filter decides it deterministically next time and the question never recurs for any offer.
- **A `not-discriminating` question is routed to the specification, not to the offer.** It is presented as what it is: the product is defined too loosely to judge. Answering it means editing the product, and the screen says so rather than offering a yes/no that fixes nothing.
- The sidebar entry for review stops being marked unavailable.

Explicitly **not** in scope: LLM verification of uncertain offers. The design routes `uncertain` to the model first and to the user only when still unclear; that step needs `ANTHROPIC_API_KEY` and belongs with the definition chat. This change builds the destination that step would feed, and the queue is fed by the deterministic filter alone until then.

## Capabilities

### New Capabilities

- `review-queue`: presenting outstanding questions and resolving them. Covers what a question shows, what answers are possible, what each answer causes, which questions are not answerable per offer, and what an answer leaves behind.

### Modified Capabilities

- `search-pipeline`: deduplication currently spans open items only, which is sound while nothing can be resolved. Once answers exist, a resolved decision MUST prevent the same question returning; the existing scenario permitting a new item after resolution needs to be narrowed to a *different* reason.
- `data-persistence`: a review item must additionally carry the structured classification reason and the recorded answer. The current requirement lists exactly the columns that exist today — question text, status, timestamp — and none of them can express what was decided.
- `product-mutation`: amending `matchRules` from a review answer, under the same amend-never-reconstruct rule that governs threshold edits. Rebuilding a spec from parts silently drops `searchQueries` and the attribute maps, and still validates.

## Impact

**Schema** — `review_items` gains columns for the structured reason and the answer. A migration; the table is written by the pipeline and read by the dashboard, so both processes must agree on it.

**Code** — new `app/review/` route and view module; new mutations for resolving; `amendMatchRules` in `src/lib/spec.ts`; `hasOpenReviewFor` in `src/lib/pipeline/run.ts` widened to consider resolved decisions; `src/lib/view/dashboard.ts` KPI target.

**Write path** — resolution is a Server Action returning a result rather than throwing, like every existing mutation. Confirming an offer writes a price point and may amend a spec, which must be transactional: an amended spec with no price point, or the reverse, leaves the user's answer half-applied with nothing indicating it.

**Alerting** — a confirmed offer writes a price point, and a price point can meet the threshold. Whether resolving a review can raise an alert immediately, or only the next run does, is a decision the design must make rather than inherit by accident.

**No API key required** to build, test or verify this change end to end.
