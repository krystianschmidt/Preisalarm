## Context

The repository is greenfield: `README.md`, `CLAUDE.md`, and three specification documents in `docs/`, with no application code. This is the first change, so it also establishes the minimum project foundation the rest of the work will sit on.

Two facts drive the design. First, `docs/preisalarm-tool-implementierungsplan.md` Phase 2 states plainly that its `RawOffer` mapping is an assumption and that field names must be verified against a live response before anything is built on them. Second, the same plan's Phase 6 filter sketch contains a conditional whose two branches are identical, with a comment deferring the per-unit/per-set decision to *"je nach Datenlage"*. Nothing downstream — filter, alert, chart — can be specified honestly until both are settled.

The operating constraint throughout is the SerpApi free tier at roughly 100 searches per month. Live requests are a scarce, metered resource, which shapes the testing strategy more than anything else in this change.

## Goals / Non-Goals

**Goals:**

- Replace the assumed SerpApi field mapping with one verified against a real response, and record the evidence.
- Commit a real response fixture so all later matching work is testable offline at zero quota cost.
- Settle the per-unit/per-set question with a deterministic, explainable rule and a single well-defined threshold comparison basis.
- Make the *unknown* verdict impossible to ignore accidentally — it must be a type-level obstacle, not a convention.
- Establish only as much project scaffolding as executing a `tsx` script and a test suite requires.

**Non-Goals:**

- The Next.js application, the database, Drizzle, the worker, and all UI. Later changes.
- The deterministic match filter and LLM verification. They consume this capability; they are not built here.
- The review queue. This change defines the verdict that will feed it, not the queue itself.
- Search-budget policy — how often each product is checked and how many queries a spec generates. A real and pressing question, but a separate change.
- Multi-currency handling. EUR is assumed throughout; currency is carried through but never converted.

## Decisions

### Minimal scaffold rather than the full Phase 1 setup

The plan's Phase 1 scaffolds Next.js, Tailwind, Drizzle, and the Anthropic SDK together. This change installs only TypeScript, `tsx`, a test runner, and `zod`.

*Why:* nothing here renders or persists anything. Pulling in a web framework and an ORM to run a search script would mean maintaining configuration the change cannot exercise, and a broken Next.js build would block work that has nothing to do with Next.js. The folder layout still follows the plan (`src/lib/search/serpapi.ts` exactly as specified) so the later scaffold change drops in around it rather than relocating it.

*Alternative considered:* full Phase 1 scaffold first. Rejected as sequencing that puts the least certain work behind the most boilerplate.

### A new `src/lib/price/` module, not a function inside the filter

Unit resolution lives in `src/lib/price/unit.ts` — a directory the implementation plan does not have.

*Why:* the plan implicitly treats unit handling as a detail of `match/filter.ts`, which is how it ended up as an unresolved comment inside a conditional. It has its own inputs, its own verdict type, and at least three consumers (filter, alerting, and the UI surfaces that display a category price). Giving it a module boundary is what makes it specifiable and testable in isolation.

*Alternative considered:* a helper inside `match/filter.ts`. Rejected — it would be reachable only through the filter, and alerting needs it independently.

### Deterministic pattern matching, not the LLM

Bundle detection runs on every offer, so per the project's determinism-first invariant it cannot be a model call.

*Why:* this is also the case where the LLM is weakest in a way that matters. A model asked "is this price per tyre or per set?" will answer confidently either way; the failure is silent and the blast radius is a false alert quoting a price four times better than reality. A regex that finds no marker returns *unknown* honestly.

*Alternative considered:* LLM fallback for the unknown branch. Deferred rather than rejected — the verdict type leaves room for it, but the escalation path in the MVP is the review queue, where a human answers once and the answer can become a permanent rule.

### Verdict as a discriminated union

```
  type UnitResolution =
    | { verdict: 'resolved'; bundleCount: number; perUnitPrice: number; evidence: …; confidence: … }
    | { verdict: 'unknown';  reason: …;           evidence: … }
                                    ▲
                     no bundleCount and no perUnitPrice field exists
                     on this branch — reading one is a compile error
```

*Why:* the alternative — a nullable `bundleCount` — makes `count ?? 1` a one-character mistake that silently reintroduces exactly the 4× error this change exists to prevent. Making the field absent rather than null means a consumer must narrow the union before it can read a price, and the compiler enforces that the unknown case was considered.

*Alternative considered:* nullable count with a lint rule. Rejected; a type that cannot express the mistake beats a rule that flags it.

### Per-unit as the canonical basis

Every resolved offer is reduced to a per-unit price, and all comparison derives from it.

```
  offer price P, bundle count N        desired quantity Q
            │                                  │
            ▼                                  │
      perUnit = P / N                          │
            │                                  │
            ├──── scope 'per_unit' ───▶ compare perUnit
            │                                  │
            └──── scope 'total' ──────▶ compare perUnit × Q
```

*Why:* it is the only basis on which offers quoting different bundle sizes are commensurable. Note the `total` branch multiplies by the *desired* quantity, not the offer's bundle count — an offer selling two tyres is judged on what four would cost, which is the question the user actually asked. Comparing the raw offer price against a total threshold, the obvious shortcut, silently favours offers that bundle fewer items.

### Absent marker keyed on desired quantity

No marker resolves to a count of 1 when the spec wants one item, and to *unknown* when it wants several.

*Why:* silence carries different information in the two cases. For a specific pair of headphones, an unmarked title is a single unit essentially always. For tyres, unmarked titles are genuinely split between per-tyre and per-set depending on the merchant, and the fixture is expected to confirm this. Keying the rule on `quantity > 1` uses information already in the spec and needs no new field.

*Alternative considered:* an explicit `bundlingPossible` flag on the spec. Rejected as redundant with `quantity`, and as one more slot the definition chat would have to fill.

### Zod validation at the provider boundary

The response is validated before mapping rather than being read off an `any`.

*Why:* the whole point of this change is that the provider's shape is not known with certainty and can drift. Mapping through `any`, as the plan's sketch does, converts a field rename into zero offers found — indistinguishable from a genuinely empty market, and therefore invisible until someone wonders why alerts stopped. Validation converts it into a loud error naming the field.

### Findings live in `docs/`, not in the change directory

The verified field mapping and observed title patterns are written to `docs/findings/`.

*Why:* change directories get archived. These are durable facts about an external system that later changes need. `docs/` is where this project already keeps its source of truth.

### Vitest as the test runner

*Why:* the suite will eventually need to cover React components, and running one runner across the project is worth a dev dependency. Node's built-in `node:test` was the alternative — zero-dependency and sufficient for this change alone, but it would be replaced within a change or two.

## Risks / Trade-offs

**Bundle-marker regexes produce false positives on technical specifications** → Tyre and wheel titles are dense with `NxM` patterns that are not bundle counts: bolt patterns (`5x112`, `4x100`), dimensions, and load ratings. A naive `\d+x` matches all of them. Mitigation: the multiplier pattern must not be followed by a digit, must sit on a token boundary, and a resolved count must fall within a plausibility ceiling. The curated title corpus must include these near-misses as explicit negative cases.

**One fixture will not cover enough title variety** → A single query returns one category from one region at one moment. Mitigation: capture two or three queries spanning a fuzzy category and a concrete product, and supplement with a hand-curated corpus of title strings for unit tests — clearly marked synthetic, and kept separate from the untouched real fixture.

**The fixture goes stale as the provider evolves** → Tests keep passing against a shape production no longer returns. Mitigation: boundary validation means live runs fail loudly rather than degrading; re-capture is a cheap, scripted operation. Accepted rather than solved — an occasional live contract check is a later concern.

**Quota burn during the spike** → Each exploratory query is roughly 1% of the monthly allowance. Mitigation: the capture script always writes to disk so no query is spent twice, iteration happens against saved payloads, and the task list carries an explicit query budget. Identical queries are cached by the provider for about an hour, which makes an immediate re-run free.

**Floating-point division on money** → `498 / 4` is exact, but per-unit prices in general are not, and errors compound once these values are summed or stored. Mitigation: no rounding at this layer, presentation rounds once. The deeper question of representation is deferred to the change that introduces the database.

**Over-fitting the rule to tyres** → The showcase case is the one most represented in the fixture, and set vocabulary is domain-flavoured. Mitigation: the rule keys on `quantity`, which is category-neutral; the vocabulary list is data, not logic, and can grow without restructuring.

## Migration Plan

Nothing to migrate — greenfield, no consumers. Deployment is local development only.

The one operational prerequisite is a `SERPAPI_KEY` in `.env` before the capture script can run. Everything else in the change, including the entire test suite, runs without it.

Rollback is deletion: no schema, no persisted state, no external side effects beyond consumed search quota, which is not reversible but is bounded by the task budget.

The `RawOffer` sketch in the implementation plan's Phase 2 and the deferred conditional in its Phase 6 are superseded by this change's findings and specs. Both documents stay as written — they are a record of what was planned, and rewriting them would erase the reasoning this change is built on.

## Open Questions

- **Should merchant identity override title parsing?** If the fixture shows a merchant that consistently quotes per set, a merchant-keyed rule would resolve many unknowns cheaply. Deferred until the fixture shows whether the pattern is real, and it belongs with the review-learning work.
- **Is there a useful plausibility band on per-unit prices?** A resolved per-unit price wildly outside a plausible range for the category is evidence the count is wrong. This needs category price knowledge the system does not have yet.
- ~~**How is money represented once persisted?**~~ **Settled** by change `datenmodell-und-produkt-spec`: stored amounts are integer minor units (`src/lib/price/money.ts`), derived per-unit values stay full-precision floats and are never persisted. Reasoning in that change's `design.md`.
- **Do unknown-verdict offers go straight to the review queue, or only when they would otherwise have cleared the threshold?** Routing every unknown creates queue noise; routing only near-threshold ones needs a comparison the unknown verdict forbids. A real tension, and one for the review-queue change.
