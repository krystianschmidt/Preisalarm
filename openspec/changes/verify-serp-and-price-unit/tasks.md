## 1. Project foundation

- [x] 1.1 Initialize `package.json` with pnpm, `"type": "module"`, and Node LTS engine field
- [x] 1.2 Add dev dependencies: `typescript`, `tsx`, `@types/node`, `vitest`; add runtime dependency `zod`
- [x] 1.3 Add `tsconfig.json` with strict mode enabled, `moduleResolution` suited to ESM, and `src/` as the root
- [x] 1.4 Add `.gitignore` covering `node_modules`, `.env`, `/data`, `.next`, and build output
- [x] 1.5 Create `.env.example` with `SERPAPI_KEY`, `SEARCH_GL=de`, `SEARCH_HL=de`, `SEARCH_GOOGLE_DOMAIN=google.de` (no values), and confirm `.env` is gitignored
- [x] 1.6 Add scripts: `test` (vitest run), `test:watch`, and `typecheck`
- [x] 1.7 Verify `pnpm test` and `pnpm typecheck` both run green on an empty suite

## 2. SERP client and boundary validation

- [x] 2.1 Define the Zod schema for the SerpApi Google Shopping response envelope in `src/lib/search/serpapi.ts`, initially reflecting the plan's assumed field names — this is the hypothesis task 4.x will correct
- [x] 2.2 Define the `RawOffer` type with every field the plan lists, all optional fields typed to permit `null`
- [x] 2.3 Implement `searchGoogleShopping(query)`: build request parameters from `SEARCH_GL` / `SEARCH_HL` / `SEARCH_GOOGLE_DOMAIN` with the documented defaults, read `SERPAPI_KEY`, execute the request
- [x] 2.4 Raise a configuration error naming the missing variable when `SERPAPI_KEY` is absent, before any network call
- [x] 2.5 Implement error classification distinguishing transport failure, provider non-success status, and quota exhaustion as separately identifiable conditions
- [x] 2.6 Ensure no code path allows the API key into an error message, thrown value, or log line
- [x] 2.7 Map validated results to `RawOffer[]`, surfacing an unparseable price as `null` and never as `0`
- [x] 2.8 Treat a well-formed response with an empty results container as zero offers, and a response missing the container entirely as a validation error

## 3. Live capture (quota-budgeted)

> Budget for this group: **at most 6 live searches**. Every run writes to disk so no query is paid for twice. Re-running an identical query within the hour is free via the provider's cache.

- [x] 3.1 Write `scripts/capture-serp.ts` taking a query and an output filename, calling the client, and writing the complete unmodified response body to `fixtures/`
- [x] 3.2 Strip every occurrence of the API key from the payload before writing, and assert the written file contains no substring of the key
- [ ] 3.3 Capture the fuzzy-category showcase query (`Winterreifen 205/55 R16 Continental`) to `fixtures/serp-winterreifen-continental.json` — **BLOCKED: needs `SERPAPI_KEY` in `.env`**
- [ ] 3.4 Capture one additional fuzzy-category query without a brand token (`Winterreifen 205/55 R16`) to observe unbranded and set-priced listings — **BLOCKED: needs `SERPAPI_KEY`**
- [ ] 3.5 Capture one concrete-product query (`Sony WH-1000XM5`) to `fixtures/serp-sony-xm5.json` as the single-quantity contrast case — **BLOCKED: needs `SERPAPI_KEY`**
- [ ] 3.6 Record the exact queries, timestamps, and remaining quota in the findings document — **BLOCKED: depends on 3.3–3.5**

## 4. Verify the mapping against reality

- [ ] 4.1 Read the captured fixtures and record which fields are present on every result versus absent on at least one — **BLOCKED: depends on group 3**
- [ ] 4.2 Correct the Zod schema and `RawOffer` mapping from 2.1–2.2 to match the observed field names and nullability — this supersedes the plan's assumed mapping — **BLOCKED: depends on 4.1**
- [ ] 4.3 Write `docs/findings/serpapi-response.md`: verified field names, guaranteed-versus-optional classification, the fixture that justifies each conclusion, and any field the plan named that does not exist — **PARTIAL: file created with the unverified hypothesis and a capture checklist; the findings themselves need group 3**
- [ ] 4.4 Add tests mapping each committed fixture to offers, asserting field-level expectations including the null-price and null-merchant cases — **PARTIAL: the field-level assertions exist against synthetic envelopes in `tests/search/serpapi.test.ts`; the real-fixture cases need group 3**
- [x] 4.5 Add a test asserting a response missing the results container raises a validation error rather than returning an empty list
- [x] 4.6 Add a guard ensuring the test suite issues zero live requests even when `SERPAPI_KEY` is present in the environment

## 5. Price unit resolution

- [ ] 5.1 Extract every distinct bundle-marker phrasing observed across the captured fixtures and record it in `docs/findings/price-unit-patterns.md`, with the observed frequency of unmarked titles in the tyre queries — **BLOCKED: depends on group 3**
- [x] 5.2 Define the `UnitResolution` discriminated union in `src/lib/price/unit.ts` — a `resolved` branch carrying bundle count, per-unit price, evidence, and confidence, and an `unknown` branch carrying reason and evidence, with no count or price field present on it
- [x] 5.3 Implement multiplier detection (`4x`, `4 x`, `x4`) with a token boundary requirement and a rule that the multiplier must not be followed by a digit, so bolt patterns like `5x112` and `4x100` do not match
- [x] 5.4 Implement explicit piece-count detection (`4 Stück`, `4 Stk`, `4er`), case-insensitive
- [x] 5.5 Implement set-vocabulary detection (`Satz`, `Set`, `Komplettsatz`) resolving to the specification's desired quantity, reported at lower confidence than an explicit numeric marker
- [x] 5.6 Implement the multi-marker rule: agreeing markers resolve to the shared count, disagreeing markers yield `unknown`
- [x] 5.7 Implement the absent-marker rule keyed on desired quantity — count 1 when quantity is 1, `unknown` when quantity exceeds 1
- [x] 5.8 Apply a plausibility ceiling on resolved counts and yield `unknown` above it
- [x] 5.9 Return `unknown` for any offer with a null price, regardless of its title
- [x] 5.10 Populate evidence (matched marker text or inference basis) and confidence on every result, and a reason on every `unknown`

## 6. Normalization and threshold basis

- [x] 6.1 Compute per-unit price as offer price divided by resolved bundle count, retaining full precision with no rounding at this layer
- [x] 6.2 Implement the comparison-basis function: per-unit scope compares the per-unit price; total scope compares per-unit price multiplied by the specification's desired quantity
- [x] 6.3 Make threshold comparison unreachable for `unknown` results, enforced by the union rather than by a runtime check
- [x] 6.4 Expose the bundle-count-versus-desired-quantity mismatch on resolved results without making mismatched offers ineligible for comparison

## 7. Test the resolution rules

- [x] 7.1 Build a curated title corpus under `fixtures/titles/`, clearly marked synthetic and kept separate from the untouched real fixtures
- [x] 7.2 Include negative cases in the corpus: `5x112` and `4x100` bolt patterns, tyre dimensions, and load/speed ratings that must not register as bundle markers
- [x] 7.3 Table-driven tests for every marker form: leading multiplier, trailing multiplier, piece count, `4er`, set vocabulary, mixed case
- [x] 7.4 Tests for conflicting markers, absent markers at quantity 1 and quantity 4, counts above the plausibility ceiling, and null prices
- [x] 7.5 Tests for every threshold scenario in the spec, including the 498 €/4 non-match, the 118 €/1 match, the 240 €/2 mismatched-bundle match, and the per-unit 124.50 € case
- [x] 7.6 Test that evidence and confidence are populated as specified for explicit numeric markers versus set-vocabulary inference
- [ ] 7.7 Run every real captured offer through resolution and record the resolved/unknown split in the findings document — this number is the input to the review-queue sizing question — **BLOCKED: depends on group 3**

## 8. Close out

- [x] 8.1 Confirm `pnpm test` and `pnpm typecheck` pass with no live network access
- [x] 8.2 Confirm no committed file contains the API key, including the fixtures
- [ ] 8.3 Update `CLAUDE.md`: replace the caveat that SerpApi field names are unverified with a pointer to `docs/findings/serpapi-response.md`, and note that per-unit/per-set is now resolved by `src/lib/price/unit.ts` — **PARTIAL: the per-unit/per-set note is written and the findings pointer added, but the caveat itself stands because the field names genuinely are still unverified**
- [x] 8.4 Fill in the `context:` block of `openspec/config.yaml` with the stack and conventions now that the foundation exists
- [x] 8.5 Run `openspec validate --change verify-serp-and-price-unit` and resolve any findings
