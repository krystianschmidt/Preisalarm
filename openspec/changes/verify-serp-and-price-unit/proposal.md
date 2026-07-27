## Why

Every downstream part of this product — the deterministic filter, the alert threshold check, the price-history chart — is built on two assumptions that have never been checked against reality: that SerpApi's `shopping_results` fields are shaped the way `docs/preisalarm-tool-implementierungsplan.md` guesses, and that an offer's price can be compared to a user's threshold at all. The second assumption is the dangerous one. A Google Shopping listing for tyres may quote a price per tyre or per set of four, and the distinction lives in inconsistent German prose in the title (`4x …`, `… (4 Stück)`, `… Satz`, or nothing at all). Comparing a per-tyre price against a per-set threshold produces a **4× error in the direction that fires false alerts** — the tool's single most user-visible failure mode.

The implementation plan's own leading principle is *"Datenquelle zuerst"*: understand the data before building on it. Its Phase 6 filter sketch already concedes defeat on this point, with both branches of the `per_unit` / `total` conditional returning the same value under a comment deferring the decision to *"je nach Datenlage"*. This change gets the Datenlage and makes the decision.

## What Changes

- Add a minimal TypeScript/Node project foundation — `package.json`, `tsconfig.json`, `.env` / `.env.example` handling, `.gitignore` — sufficient to execute standalone `tsx` scripts. This is deliberately **not** the full Next.js scaffold; the app shell is a separate change.
- Add a SERP client (`src/lib/search/serpapi.ts`) that queries Google Shopping with the project's region settings and maps responses to a `RawOffer` shape whose field names are **verified against a real response**, not assumed.
- Add a one-shot capture script that writes a real, unmodified SerpApi response to a committed fixture file, so all later filter and pipeline work is testable without consuming the ~100-searches/month free quota.
- Introduce **price unit resolution**: a deterministic pass that classifies each offer's price as covering a single item or a bundle of N, records the evidence and a confidence level, and normalizes prices to a per-unit and per-bundle basis so threshold comparison is well-defined.
- Establish that unit resolution can return an explicit *unknown* verdict, which downstream consumers must treat as ambiguity to escalate — never as a silent guess.
- Record the verified field mapping and the observed price-unit patterns as written findings in the repo, so later changes inherit facts instead of re-deriving them.

Not in scope: the deterministic match filter, the LLM verification path, the review queue, the database, the worker, and all UI. This change produces the verified foundation those depend on.

## Capabilities

### New Capabilities

- `offer-search`: Retrieving raw product offers from the SERP provider. Covers query execution, region configuration, the `RawOffer` contract and which of its fields are guaranteed vs. optional, error and quota-failure behavior, and the recorded fixture used for deterministic testing.
- `price-unit-resolution`: Determining what quantity an offer's price actually covers, and normalizing offers so a price can be meaningfully compared against a user's threshold. Covers bundle-count detection from offer titles, the accept/unknown verdict, evidence and confidence reporting, and the per-unit / per-bundle normalization contract.

### Modified Capabilities

None. `openspec/specs/` is currently empty; these are the first capabilities in the project.

## Impact

- **New code**: `src/lib/search/serpapi.ts`, `src/lib/price/unit.ts`, a capture script under `scripts/`, and their tests.
- **New fixtures**: at least one real SerpApi response committed under `fixtures/` (secrets stripped), plus curated title samples for unit-resolution tests.
- **New dependencies**: `zod` (response validation), `tsx` + `typescript` + `@types/node` (dev), and a test runner. No Next.js, Drizzle, or Anthropic SDK yet.
- **External services**: consumes a small, bounded number of real SerpApi searches (budgeted explicitly in tasks). Requires `SERPAPI_KEY` in `.env`.
- **Documentation**: the verified field mapping supersedes the `RawOffer` sketch in `docs/preisalarm-tool-implementierungsplan.md` Phase 2, and the resolved per-unit/per-set semantics settle the open question its Phase 6 filter sketch defers. Both docs stay as-is; the change records findings alongside them rather than rewriting the specification history.
- **Downstream contracts**: later changes (match filter, alerting, price history) must consume normalized prices from `price-unit-resolution` rather than raw offer prices, and must handle the *unknown* verdict as an escalation path.
