## Why

Five changes were built in one sitting, each one green before the next began. That is a decent way to make progress and a poor way to notice drift: nothing has ever looked at the codebase *as a whole* rather than as the delta of the moment. A survey done for this proposal found four things that no individual change could have caught, because each is only visible from outside the change that created it.

**There is no automated quality gate at all.** No ESLint, no Prettier, no `lint` script. Every rule the project follows — no literal hex in components, no server module in a client bundle, no raw stored integer in a template — is enforced by me remembering it. That is exactly the "build on it until it works" failure mode: it holds until attention lapses, then fails silently.

**A real defect is already in the tree.** `src/lib/view/detail.ts:218` hardcodes `describeUnknownReason("absent-marker")` for *every* offer whose unit could not be resolved. An offer that failed because its markers contradicted each other, or because it had no price at all, is shown to the user as "unclear whether per item or per set". The review queue this feeds is the product's core idea, and it is being handed a fixed answer instead of the real one.

**Dependencies carry 10 known vulnerabilities**, one critical and four high — `vitest`/`vite` (arbitrary file read via the UI server), `postcss` (path traversal, XSS), `sharp` (libvips CVEs). All reachable only in development, which lowers urgency but does not make them acceptable in a tree nobody has audited once.

**Dead code has accumulated.** `OfferPresentation` and `UNIT_UNKNOWN_REASONS` were written in `format.ts` and never used by anything — the detail view built its own offer shape instead. `getSqlite`, `loadNewestPoint` and a pointless `export { makePriceView }` re-export are equally unreferenced.

## What Changes

**Automated gates, so the rules stop depending on memory:**

- Add ESLint with the Next.js and TypeScript configurations, plus rules for the project's own invariants where a rule can express them.
- Add Prettier and format the tree once, so diffs stop carrying whitespace noise.
- Add `pnpm lint`, `pnpm format:check`, and a single `pnpm verify` that runs lint, typecheck, tests and the dependency audit together — one command that says whether the tree is sound.

**Fix what the survey found:**

- Report the *actual* unresolved-unit reason on offers instead of a hardcoded one.
- Remove the dead exports and the pointless re-export.
- Resolve the dependency vulnerabilities, primarily by moving off `vitest` 2.x.

**Close the structural gaps:**

- Make `describeUnknownReason` take the typed reason union rather than a bare `string`, so an unhandled case is a compile error rather than a fallback message.
- Give the detail view's offer construction a single source for its unresolved-unit handling instead of re-deriving state from the stored bundle count.
- Add test coverage measurement and record where coverage is genuinely thin, rather than assuming 265 passing tests means the surface is covered.

**Documentation:**

- Reconcile `CLAUDE.md` and `docs/` with what the code actually does, and record which statements are verified versus assumed.

Not in scope: new features, the remaining screens, and anything needing an API key. This change adds no capability to the product — it makes the existing one trustworthy.

## Capabilities

### New Capabilities

- `engineering-standards`: The automated gates that keep the codebase sound without relying on anyone remembering the rules. Covers the verification command and what it must include, the lint and format baseline, the dead-code policy, dependency vulnerability handling, and the requirement that documentation claims be marked verified or assumed.

### Modified Capabilities

- `product-detail-view`: The "Current offers list" requirement gains the obligation that a review reason state the *actual* cause. The current implementation contradicts the spirit of the existing scenario by always reporting the same one, so the requirement is tightened rather than merely extended.

## Impact

- **New dev dependencies**: ESLint with its Next/TypeScript configs, Prettier, and a coverage provider. `vitest` moves to a version without the known advisories, which may pull `vite` 6+.
- **Tree-wide formatting**: a one-time Prettier pass touches most files. Done as its own commit so it never obscures a behavioural diff.
- **Existing code**: `src/lib/view/detail.ts` (the reason defect and the offer construction), `src/lib/price/format.ts` (dead code removed, `describeUnknownReason` retyped), `src/db/index.ts`, `src/db/migrate.ts`, `src/lib/view/product.ts` (unused exports).
- **Risk of the upgrade**: a major `vitest` bump can break the suite. The tests are the instrument being used to prove nothing else broke, so the upgrade lands first and alone, and the suite must pass unchanged before anything else in this change proceeds.
- **No API keys and no SerpApi quota required.**
