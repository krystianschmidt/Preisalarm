## Why

The system can fetch offers and can work out what an offer's price covers, but nothing decides whether an offer is the thing the user asked for. A search for "Winterreifen 205/55 R16 Continental" returns wheel rims, valve caps, 195/65 tyres and summer sets alongside the real matches, and today every one of them would be treated identically.

This is the component the project's central invariant is about. *Determinism first, LLM only on ambiguity* is not a preference — it is what keeps the model off the hot path where it would be asked to judge every offer of every product on every run, at a cost and latency the tool cannot carry, with no explanation of why a given offer was accepted. The filter is what makes the LLM a fallback rather than the mechanism.

The failure it prevents is specific: **an offer that plainly does not match being recorded as a price point.** A 195/65 R15 tyre priced at 60 € entering the history of a 205/55 R16 spec does not merely add noise — it becomes the lowest price ever recorded, drags the current best price below the target, and fires an alert for a product the user cannot buy. One bad match poisons the chart, the KPI row and the notification at once.

## What Changes

- Add `src/lib/match/filter.ts` with `classifyOffer(spec, offer)` returning one of three verdicts: `accept`, `reject`, or `uncertain`.
- Apply the specification's match rules deterministically: required title tokens, the brand allowlist, and the condition constraint.
- Apply a price sanity check that rejects offers implausibly far from the threshold, using the comparison basis rather than the raw offer price.
- Route every offer whose price unit could not be resolved to `uncertain`, never to `accept` or `reject` — an offer whose price is not comparable cannot be judged on price.
- Report, for every verdict, which rule produced it, so an accepted offer can be explained afterwards and a rejected one can be argued with.
- Bias the classification toward `uncertain`: a spec with no discriminating rules must not produce blanket acceptance.
- Add a curated offer corpus covering the near-misses this domain actually produces — wrong tyre size, wrong season, rims sold under tyre-like titles, accessories.

Not in scope: the LLM verification that consumes `uncertain` (Phase 7), creating review items, the pipeline that orchestrates search → filter → store (Phase 8), and any UI. This change produces the decision; wiring it up comes next.

## Capabilities

### New Capabilities

- `offer-matching`: Deciding whether a found offer satisfies a tracked specification. Covers the three-verdict contract, the deterministic rules applied and their precedence, the explanation attached to each verdict, the handling of offers whose price unit is unresolved, and the deliberate bias toward escalation over silent acceptance.

### Modified Capabilities

None. This change consumes `product-spec`, `offer-search` and `price-unit-resolution` without changing any of their requirements.

## Impact

- **New code**: `src/lib/match/filter.ts` and its tests, plus a curated offer corpus under `fixtures/offers/`.
- **New dependencies**: none.
- **Existing code**: unchanged. `RawOffer`, `ProductSpec` and `resolveOfferForSpec` are consumed as they are.
- **Downstream contracts**: the pipeline must treat `uncertain` as an escalation path rather than a synonym for reject, and must record the reported reason so a review question can quote it.
- **Verification limits**: no real SerpApi response has been captured yet, so the filter can only be exercised against hand-written offers. The corpus is built from the near-misses the domain is known to produce, and the change records explicitly that it is unverified against live data — the same standing caveat as `offer-search`.
- **No API keys and no SerpApi quota required.**
