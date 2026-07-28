## Context

Six components exist and have never met: the search client, unit resolution, the filter, the persistence layer, the alerting layer, and the specification schema. Each is tested against inputs its own tests constructed.

That last part is the point. `classifyOffer` was tested with hand-built `RawOffer` objects; `pricePoints` was tested with hand-built insert values. Whether the thing the filter accepts is shaped like the thing the table wants has never been checked by anything. This change is where that either works or does not — and if it does not, that is a finding to report rather than to smooth over with an adapter.

Two constraints are inherited rather than chosen. Searches cost real money against a ~100/month free tier, and the concept names per-spec isolation as an invariant because external APIs fail unpredictably.

## Goals / Non-Goals

**Goals:**

- One function that takes a product and does the whole job, with the search function injected.
- Every verdict routed somewhere, including `uncertain` — which is the whole reason the verdict exists.
- Failures contained to the query or the product, never the run.
- A search ceiling that cannot be bypassed by a loop bug.
- A run summary detailed enough to tell "found nothing" from "failed silently".
- Review items deduplicated, for the same reason alerts are.

**Non-Goals:**

- The LLM verification between `uncertain` and the review queue. Without it, uncertain goes straight to review — more manual answers, no wrong ones. The step slots in later without changing the routing.
- The scheduler. The worker will be a cron wrapper around this function.
- Rate limiting between queries beyond the ceiling. Relevant when a run makes dozens of requests; it currently makes a handful.
- Recording that a run found nothing for a product. Needed to fix the vanished-offer gap in alert dedup, but that is a data-model change and belongs with its own decision.

## Decisions

### The search function is injected

`runPipelineForProduct(db, product, { search, ... })`.

*Why:* the pipeline is the only component that spends quota, so it is the one component whose tests must not be able to spend any. Injection also lets the whole path be driven from the existing offer corpus, which means the seams get exercised by every test rather than only by a manual run.

*Alternative considered:* importing `searchGoogleShopping` directly and stubbing the global `fetch`. Rejected — it works, but it couples the pipeline's tests to the search client's request shape, so a change in one breaks tests of the other for no reason.

### Resolution happens once, at the top of the offer loop

```
  offer
    │
    ▼
  resolveOfferForSpec(spec, offer)   ← once
    │
    ├──▶ classifyOffer(spec, offer, resolution)
    │
    └──▶ stored bundleCount + unresolvedReason
```

*Why:* the alternative is resolving in the filter and again when building the insert. Those two calls would agree today and could diverge after any change to the resolution rules — producing a price point whose recorded bundle count contradicts the decision that admitted it. The filter already takes the resolution as an argument precisely so this can be true.

*Which invariant this protects:* per-unit vs. per-set consistency. It is the project's central trap, and "the same offer resolved twice" is a fresh way to fall into it.

### `uncertain` writes a review item and no price point

*Why:* an uncertain offer's price is not comparable — that is what uncertain means. Writing a price point for it would put an uninterpretable number into the history that the chart, the KPI row and the alert all read. Writing nothing at all would make the review queue permanently empty while the tool quietly ignored ambiguous results.

*Which invariant this protects:* on doubt, ask. This is the first place in the system where "ask" becomes an actual stored question rather than a return value.

### Review items are deduplicated by product and offer identity

An offer with an open review item does not produce a second one.

*Why:* exactly the argument alert dedup rests on. A daily run would otherwise ask the same question every day, and a queue that grows by three identical entries per day is one the user stops opening. The queue's value is that every entry is worth answering.

*Cost and open edge:* identity is the offer URL, inheriting whatever instability that has — the same risk already recorded for `matches`. An offer whose URL carries a per-request token would be asked about repeatedly. Flagged rather than solved, because the fix is the same fix in both places.

### The budget is enforced by a counter passed through the run, not per product

*Why:* a per-product limit does not bound a run. Twelve products at three queries each is thirty-six searches — over a third of the monthly allowance in one execution, with every individual product behaving correctly. The ceiling has to be a property of the run.

*Where it lives:* here, because this is the only component that issues searches. The worker will inherit it rather than reimplementing it, which is deliberate — a second budget check in the scheduler would be a second place the rule lives.

### Failures are collected, not thrown

Each query and each product is wrapped, and the failure lands in the run summary.

*Why:* the isolation invariant, and the fact that a background run has no one watching. A thrown error at the top level ends the run and — worse — makes it indistinguishable from a run that completed with nothing to do. The summary is the only evidence such a run leaves.

*Cost:* the caller must actually read the summary. The worker change has to surface it, or this becomes a silent-failure mechanism with extra steps.

### Alerting is called once per product, after its writes

*Why:* the alerting layer's deduplication is defined per product, and it reads history from the database. Calling it per offer would evaluate the same product several times in one run, and only the first call would see a complete picture. Calling it after the writes means it sees what this run recorded.

## Risks / Trade-offs

**The seams may not fit, and this change is where that shows** → Every component was verified against inputs its own tests built. If `RawOffer` does not carry what a price point needs, or the filter's reason shape does not fit a review item's question, that surfaces here. Mitigation: treat a mismatch as a finding to report, not as something to bridge with a quiet adapter. An adapter added in a hurry is how a seam becomes permanent.

**Green pipeline tests prove wiring, not matching quality** → The corpus is hand-written, so a passing end-to-end test says the parts connect, not that real offers would be judged correctly. Mitigation: state it plainly in the findings; the standing note about replaying the first real capture now covers the pipeline too.

**Review-item dedup inherits the URL-stability question** → If offer URLs carry per-request tokens, both `matches` and review items degrade to no deduplication at all, and the queue fills with duplicates. Mitigation: recorded as the same open question in both places, resolvable only against a real capture.

**The budget ceiling can hide a real problem** → A run that stops at the ceiling looks similar to a run that finished. Mitigation: the summary must say the budget was exhausted and which products went unprocessed, so a truncated run is never mistaken for a complete one.

**Uncertain volume is unknown** → With no LLM step, every uncertain offer becomes a question. Whether that is three per week or three hundred depends on data nobody has. Mitigation: the summary counts review items created, so the first real run answers the question instead of a guess doing it.

**Per-product isolation can mask a systemic failure** → If the search provider is down, every product fails individually and the run reports twelve failures rather than one cause. Mitigation: the summary lists them; recognising the pattern is a reporting concern for the worker, not a reason to abandon isolation.

## Migration Plan

Additive: one module, no schema change, no new dependency. Nothing calls it yet, so nothing can break.

A real run needs `SERPAPI_KEY`. Tests do not — the search function is injected and the suite blocks the network regardless.

Rollback is deleting the module. It writes price points, matches and review items, so a bad run leaves data; the write path added earlier can delete a product and its dependents, which is the recovery route.

## Open Questions

- **Should a run record that it happened even when it found nothing?** Alert deduplication currently cannot tell "the offer vanished" from "no run occurred", because both leave no price point. A per-product run record would fix it and is a data-model change worth its own decision.
- **Should queries be spread over time rather than fired back to back?** Irrelevant at a handful of requests, relevant once a dozen products run daily. Deciding now would be guessing at a rate limit nobody has hit.
- **What is the right search ceiling?** A month is 100 searches. A daily run of one three-query product is 90 — already 90% of the allowance. The ceiling this change sets is a safety net against loops, not a budget policy; the actual policy is the frequency question the concept left open and this change does not answer.
