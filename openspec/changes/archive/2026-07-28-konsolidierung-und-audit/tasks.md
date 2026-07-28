> **No API keys and no SerpApi quota are required for any task in this change.**
>
> **Order matters here more than usual.** The dependency upgrade goes first and alone, because the test suite is the instrument used to prove nothing else broke. The formatting pass goes second and alone, because it touches nearly every file. Only then do the fixes land, as readable diffs.

## 1. Dependency advisories — first, alone, nothing else in this commit

- [x] 1.1 Record the current advisory list before changing anything: 10 findings, 1 critical, 4 high — `vitest` (arbitrary file read via UI server), `vite` (fs.deny bypass, path traversal), `postcss` (path traversal, XSS), `sharp` (libvips CVEs), `esbuild` (dev-server request forgery)
- [x] 1.2 Upgrade `vitest` past the advisory, accepting the `vite` major bump it pulls in
- [x] 1.3 Run the full suite and confirm **all 265 tests still pass unchanged** — no test edited to accommodate the upgrade without recording why
- [x] 1.4 Adjust `vitest.config.ts` only as the new major requires, keeping the alias map and the no-network setup file intact
- [x] 1.5 Confirm the no-network guard still blocks live requests after the upgrade — it is a setup file, and setup handling is exactly what a major version changes
- [x] 1.6 Re-run the audit; resolve what remains or record each survivor with its dependency, why it cannot be resolved, and its actual exposure for a locally run single-user tool
- [x] 1.7 Confirm `pnpm build` still succeeds
- [x] 1.8 Commit this and nothing else

## 2. Formatting baseline — second, alone

- [x] 2.1 Add Prettier with a minimal explicit config
- [x] 2.2 Add `format` and `format:check`, the latter reporting drift without modifying files
- [x] 2.3 Run the formatter over the whole tree — **Markdown deliberately excluded: the OpenSpec specs and design documents rely on hand-placed line breaks, and reflowing them would be a large diff with no benefit. Reason recorded in `.prettierignore`**
- [x] 2.4 Confirm `pnpm test`, `pnpm typecheck` and `pnpm build` still pass — formatting must change nothing
- [x] 2.5 Commit this and nothing else, and record the commit hash in the repository so it can be added to a blame-ignore list

## 3. Lint

- [x] 3.1 Add ESLint with the Next.js and TypeScript configurations
- [x] 3.2 Enable rules that are actually meaningful here: unused variables and imports, floating promises, and the server/client import boundary — **the boundary is NOT lint-enforced: `next/core-web-vitals` has no such rule, and `server-only` cannot go in `src/db/` because Vitest does not set the `react-server` condition and every database test fails on import. Verified by trying it. `pnpm build` catches it and has done so before; recorded in CLAUDE.md**
- [x] 3.3 Deliberately do **not** add rules that half-work — a hex-literal rule would fire on `globals.css` and the chart series and be disabled within a week, and the minor-units invariant is already better enforced by the branded `MinorUnits` type
- [x] 3.4 Add `pnpm lint`
- [x] 3.5 Fix every finding rather than disabling rules; where a disable is genuinely right, comment why on the line — **zero findings on the existing tree. Verified the rules actually fire by introducing a deliberate unused variable and a dropped promise; both were reported**
- [x] 3.6 Record in `CLAUDE.md` which conventions could not be automated and why, so they are not assumed to be covered

## 4. Verification command

- [x] 4.1 Add `pnpm verify` running lint, typecheck, tests and audit
- [x] 4.2 Make it fail if any part fails, with output identifying which
- [x] 4.3 Confirm the lint, type and test portions complete without network access to the search or model providers
- [x] 4.4 Document `pnpm verify` in `CLAUDE.md` as the single command that answers whether the tree is sound

## 5. The reason defect

- [x] 5.1 Add a nullable `unresolved_reason` column to `price_points`; generate and commit the migration
- [x] 5.2 Leave existing rows null — do **not** backfill a guess, which would recreate the defect being fixed at a larger scale
- [x] 5.3 Change `describeUnknownReason` to take the `UnknownReason` union instead of `string`, with an exhaustive switch and no fallback branch
- [x] 5.4 Confirm the compiler now rejects `describeUnknownReason("absent-marker")` — the exact call that produced the defect
- [x] 5.5 Remove the hardcoded reason at `src/lib/view/detail.ts:218`; report the stored reason instead
- [x] 5.6 Present a row with no recorded reason as exactly that, rather than inventing one
- [x] 5.7 Have the seed script record honest reasons for the rows it creates — **zwei unaufgelöste Angebote mit *verschiedenen* Gründen ergänzt, damit der Review-Pfad überhaupt sichtbar ist**
- [x] 5.8 Test that conflicting markers surface as conflicting quantity information, not as an absent marker
- [x] 5.9 Test that a missing price surfaces as a missing price, not as an unclear unit
- [x] 5.10 Test that a pre-migration row reads as "reason not recorded"

## 6. Dead code

- [x] 6.1 Remove `OfferPresentation` and `UNIT_UNKNOWN_REASONS` from `src/lib/price/format.ts` — written as the offer contract, never used, a fossil of an approach abandoned mid-change
- [x] 6.2 Remove `getSqlite` from `src/db/index.ts`
- [x] 6.3 Remove `loadNewestPoint` from `src/lib/view/product.ts`
- [x] 6.4 Remove the `export { makePriceView }` re-export at the end of `src/lib/view/detail.ts`
- [x] 6.5 Re-check `MIGRATIONS_FOLDER` and the `$inferSelect` row types — keep those that describe an exported function's own contract, remove the rest — **`MIGRATIONS_FOLDER`, `priceThresholdSchema`, `matchRulesSchema` zu Interna gemacht. `SerpApiError`/`SerpApiTransportError` bleiben exportiert: sie werden von exportierten Funktionen geworfen und sind Vertragsbestandteil**
- [x] 6.6 Confirm the survey list is empty afterwards apart from deliberately retained contract types, and record which were retained and why

## 7. Structural cleanup — only where the survey found a problem

- [x] 7.1 Give the detail view's offer construction one source for unresolved-unit handling instead of re-deriving state from `bundleCount !== null`
- [x] 7.2 Extract the whitespace-normalising helper duplicated across test files into one shared place
- [x] 7.3 Do **not** refactor anything the survey did not flag — record other observations for later rather than acting on them now

## 8. Coverage

- [x] 8.1 Add a coverage provider and a `pnpm coverage` script
- [x] 8.2 Report per module, not as a single averaged figure
- [x] 8.3 Set no threshold — the output is information, not a gate, and a target invites writing tests for the easy lines rather than the risky ones
- [x] 8.4 Record the thin spots by name in the findings document, so each gap is a known fact rather than an accident — **[docs/findings/test-coverage.md](../../../docs/findings/test-coverage.md); die zwei, die zählen: `dashboard.ts` 50 % Funcs und `status.ts` 0 %**

## 9. Documentation reconciliation

- [x] 9.1 Read `CLAUDE.md` against the code and correct every statement that no longer matches
- [x] 9.2 Mark each claim about external behaviour as verified or assumed — the provider field mapping and the filter's price-plausibility constants are assumptions that currently read as facts
- [x] 9.3 Confirm `docs/system-changes.md` still lists everything done outside the project folder, including anything this change installs
- [x] 9.4 Confirm `docs/findings/serpapi-response.md` still states plainly what remains unverified

## 10. Close out

- [x] 10.1 Run `pnpm verify` and confirm it passes
- [x] 10.2 Run the app against the seeded database and confirm the three screens still work, including a review-reason case
- [x] 10.3 Record every survey finding that was deliberately **not** fixed, with the reason — **[docs/findings/audit-2026-07-28.md](../../../docs/findings/audit-2026-07-28.md)**
- [x] 10.4 Run `openspec validate konsolidierung-und-audit --type change --strict` and resolve any findings
