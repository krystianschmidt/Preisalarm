## Context

Four changes in, the pieces on either side of matching exist: `offer-search` produces `RawOffer`s, `product-spec` defines what the user wants, and `price-unit-resolution` says what an offer's price covers. Nothing connects them.

The implementation plan sketches this component in Phase 6. That sketch is worth reading as a warning rather than a template — it contains the dead conditional whose two branches were identical, which is what prompted the per-unit/per-set work in the first place. Its structure is sound; its price handling was never finished.

Two constraints from earlier changes carry straight into this one. `price-unit-resolution` returns a discriminated union whose `unknown` branch has no price at all, so any price rule has to narrow before it can compare. And no live SerpApi response has been captured, so the corpus this change is tested against is hand-written — the same standing gap that leaves two `offer-search` requirements unverified.

## Goals / Non-Goals

**Goals:**

- A pure function: specification plus offer in, verdict plus reason out. No I/O, no database, no clock.
- Three verdicts where `uncertain` is a real outcome, not a failure mode.
- A reason on every verdict, phrased so a review question can quote it.
- Escalation over silent acceptance when the specification cannot discriminate.
- A corpus of the near-misses this domain actually produces, not just obvious mismatches.

**Non-Goals:**

- LLM verification of `uncertain` offers. Phase 7.
- Creating review items, and the pipeline that orchestrates search → filter → store. Phase 8.
- Enforcing the price threshold. The filter discards wrong *products*; deciding whether a right product is cheap enough belongs to alerting.
- Scoring or ranking. A verdict is categorical; "best offer" is a view concern that already exists.
- Learning from review answers. That needs the review queue first.

## Decisions

### A pure function, no database access

`classifyOffer(spec, offer, resolution)` takes everything it needs as arguments.

*Why:* every rule here is a judgement about two values. Reaching for a database would make the function untestable without fixtures, non-deterministic in principle, and impossible to run inside a future batch without N queries. It also keeps the door open to running the filter somewhere other than the worker.

*Alternative considered:* passing a product row and parsing the spec inside. Rejected — it couples the rules to storage for no gain, and the caller has the parsed spec already.

### The caller resolves the price unit, not the filter

The unit resolution is passed in rather than computed inside.

*Why:* the pipeline needs the resolution anyway — to write `bundle_count` on the price point — and computing it twice invites the two results diverging after a rule change. It also lets the filter's tests state the resolution directly instead of reverse-engineering a title that produces it.

*Cost:* one more argument, and a caller that could pass a resolution belonging to a different offer. Acceptable; the pipeline constructs both from the same offer in one place.

### Rules ordered cheapest-and-most-decisive first

```
  1. required tokens     ─┐
  2. brand allowlist      ├─ no price involved
  3. condition           ─┘
  4. price plausibility  ── needs a resolved unit
  5. discriminability    ── nothing rejected, but nothing decisive either
```

*Why:* an offer for rims should be rejected because it is rims, not because its price looked odd. Putting the price-independent rules first means the explanation names the real problem, and an offer that is wrong on its face never reaches a price comparison that may be impossible anyway.

The order also makes `reject` beat `uncertain` for an offer that fails a title rule *and* has an unresolved price — which is correct: a wrong product stays wrong regardless of what its price covers.

*Which invariant this protects:* determinism first. A fixed order is what makes the reason stable enough to show a user.

### `uncertain` when the specification cannot discriminate

A spec with no required tokens and no brand requirement yields `uncertain` for everything that passes the other rules.

*Why:* such a spec says "winter tyres" and nothing else. Accepting every result would fill the price history with wheel bags and valve caps — and the price history is what the chart, the KPI row and the alert all read. Escalating asks the user once, and the answer can become a `mustInclude` token that decides the case deterministically forever after.

*Which invariant this protects:* on doubt, ask — never decide silently. This is the rule that keeps the invariant from being merely decorative: without it, a lazily-specified product silently accepts everything.

*Alternative considered:* accepting and letting the review queue catch problems later. Rejected — by then the offer is already a price point, and the damage (a wrong lowest-price, a false alert) is done.

### Price plausibility is a wide band, not the threshold

The price rule rejects only clear outliers, deliberately far from the target.

*Why:* the threshold is an alerting decision. A tyre set at 512 € against a 480 € target is a perfectly good match that simply is not cheap enough yet — rejecting it would erase the price history that shows it approaching the target, which is the entire point of tracking. What the rule is for is the 8 € valve cap that Google Shopping returns for a tyre query.

The band is asymmetric on purpose: far *below* the target is suspicious (wrong product, or a single item priced as a set), far *above* is merely expensive. Only the low side warrants rejection; the high side needs a much wider tolerance because a premium brand can legitimately cost several times a budget target.

### Reasons are structured, not strings

Each verdict carries a discriminated reason — which rule, and what it was looking for — rather than a pre-formatted message.

*Why:* the same reason has to serve three consumers: a log line, a German review question shown to the user, and a future rule that turns "yes that fits" into a permanent `mustInclude` token. A formatted string serves the first and blocks the third.

*Cost:* more types, and a formatting layer somewhere later. Worth it — the review-learning loop is the product's most interesting idea and this is where its raw material comes from.

### Corpus of near-misses, not obvious mismatches

The test corpus is built from what a real tyre search returns: wrong size, wrong season, rims under tyre-like titles, accessories, and the same product from a merchant who formats titles differently.

*Why:* a filter is trivially right on `Sony WH-1000XM5` versus `Winterreifen`. It earns its keep on `205/60 R16` versus `205/55 R16`, and that is exactly where a careless substring rule fails — `205/5` matches both if the token is truncated. The corpus has to contain the cases that discriminate between a correct implementation and a plausible one.

## Risks / Trade-offs

**Substring matching is blunt** → Requiring `R16` as a substring also matches `R165`, and requiring `205/55` matches `1205/55` if such a string ever appeared. Mitigation: the corpus includes adjacent-size near-misses so the failure shows up as a test rather than a wrong alert. A token-boundary rule is the obvious refinement, but tyre notation has no consistent boundaries — `205/55R16` and `205/55 R16` are both common — so a stricter rule risks false rejections, which are worse here than false uncertainty.

**Brand detection by title substring** → A merchant may omit the brand, or a title may mention a competitor ("passend für Continental-Felgen"). Mitigation: the brand rule only rejects when the specification demands a brand match, so the user opts into that strictness. The competitor-mention case is in the corpus as a known false rejection.

**The corpus is invented** → Every offer it contains was written by hand. Real titles will contain formatting this change never anticipated. Mitigation: recorded as a standing limitation alongside the same gap in `offer-search`; the first captured fixture should be replayed through the filter and the disagreements examined. This is a real limit on how much the passing tests prove.

**The price band is a guess** → Without live data there is no evidence for where "implausible" begins. Mitigation: keep the band wide, so it only catches the egregious cases, and make the multipliers named constants rather than inline numbers so tightening them later is a one-line change with a test to match.

**Condition detection is weak** → Marketplace listings state condition in a structured field this project does not receive; titles rarely mention it. Mitigation: the rule only rejects on explicit evidence, so its worst case is doing nothing. Stated plainly rather than hidden, because a user might reasonably expect a `used` specification to actually find used items, and today it mostly will not.

## Migration Plan

Additive and self-contained: a new module and its tests. Nothing imports it yet, so nothing can break. Rollback is deleting the module.

The function is pure, so there is no data, no schema and no configuration to migrate.

## Open Questions

- **Nothing reads `requiredAttributes`.** *(Found during implementation.)* The
  specification carries `requiredAttributes: { size: "205/55 R16", season:
  "winter" }`, and no rule consults it — only `matchRules.mustInclude` is
  matched against the title. A summer tyre in the right size therefore passes
  every rule and is accepted, which the corpus records as a known limit.

  In practice the definition chat will presumably put "Winterreifen" into
  `mustInclude`, but nothing enforces that, so a user who fills in attributes
  and expects them to be honoured gets silence. Three ways out: derive
  `mustInclude` tokens from `requiredAttributes` when the spec is created; have
  the filter read attributes directly; or drop `requiredAttributes` to a purely
  descriptive field and say so. The first is probably right and belongs with
  the definition chat, but the decision should be made before Phase 5 rather
  than after.

- **Should a near-miss size be `reject` or `uncertain`?** `205/60 R16` against a `205/55` spec is definitely wrong, so `reject` is right. But `205/55 R16 91V` against a spec wanting load index 94 is the design documents' own review example — and load index is an *optional* attribute today, so no rule looks at it. Whether optional attributes should produce uncertainty is worth deciding before Phase 7 gives `uncertain` somewhere to go.
- **Should the filter see the merchant?** A merchant known to sell only sets, or only rims, is strong evidence. It is also the beginning of per-merchant rules, which belongs with the review-learning work rather than here.
- **What does `used` actually match?** The condition rule is nearly inert given the data available. Either the specification should stop offering `used` until it can be honoured, or the search layer needs to carry a structured condition field. Not decidable without a real response.
