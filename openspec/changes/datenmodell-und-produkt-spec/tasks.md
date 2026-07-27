> **No API keys and no SerpApi quota are required for any task in this change.** Everything here is implementable and testable offline.

## 1. Dependencies and configuration

- [x] 1.1 Add runtime dependencies `drizzle-orm` and `better-sqlite3`; add dev dependencies `drizzle-kit` and `@types/better-sqlite3`
- [x] 1.2 Verify `better-sqlite3` compiles against the pinned Node version and record the outcome in `docs/system-changes.md` if the install touches anything outside the project — **v13 installs and builds on Node 20 but segfaults at runtime (requires Node ≥22); pinned to `^11.10.0`**
- [x] 1.3 Add `drizzle.config.ts` using `defineConfig` with `dialect: "sqlite"`, schema path `./src/db/schema.ts`, output `./drizzle`, and the database URL from `DATABASE_URL`
- [x] 1.4 Add `DATABASE_URL=./data/app.db` to `.env.example`; confirm `/data` is already gitignored
- [x] 1.5 Add scripts `db:generate`, `db:migrate`, `db:studio`, and `db:seed`

## 2. Money representation

- [x] 2.1 Add `src/lib/price/money.ts` with conversion between a decimal amount and integer minor units, rounding half away from zero at the storage boundary only
- [x] 2.2 Add a branded or clearly named type for stored minor units so a raw integer cannot be mistaken for a decimal amount in a function signature
- [x] 2.3 Tests: 498.00 → 49800, 268.99 → 26899, round trips for both, and a value with more than two decimals rounding predictably
- [x] 2.4 Test that a per-unit value is never produced by this module — it converts stored amounts only

## 3. Product specification schema

- [x] 3.1 Define the Zod schema in `src/lib/spec.ts`: type discriminator, title, category, required and optional attribute maps, brand allowlist, quantity, condition, price threshold, search queries, match rules
- [x] 3.2 Require at least one search query, and reject an empty list with an error naming the field
- [x] 3.3 Apply defaults: quantity 1, condition new, currency EUR, empty attribute maps, empty brand allowlist, empty match rules — so no field of a validated spec is undefined
- [x] 3.4 Validate the price threshold as a unit: scope required when a threshold is present, amount strictly positive, currency defaulted; a spec with no threshold stays valid
- [x] 3.5 Export the inferred `ProductSpec` type
- [x] 3.6 Implement `serializeSpec(spec)` and `parseSpec(json)`, with `parseSpec` validating and raising a field-naming error rather than returning a partial object
- [x] 3.7 Tests: the winter-tyre example validates; the Sony concrete example validates; empty search queries, unknown type, missing threshold scope, and non-positive amount each fail with the expected field
- [x] 3.8 Test the round trip — serialize then parse yields the validated original including applied defaults
- [x] 3.9 Test that parsing a corrupt stored spec raises and returns nothing partial

## 4. LLM tool schema derivation

- [x] 4.1 Derive the JSON Schema for the definition chat's `save_product_spec` tool from the Zod definition rather than hand-writing it
- [x] 4.2 Keep the spec schema structurally plain — no transforms and no cross-field refinements that cannot be expressed in JSON Schema
- [x] 4.3 Test that the derived schema declares every specification field and that its required set matches what the validator demands
- [x] 4.4 Test that an object conforming to the derived tool schema passes `parseSpec`

## 5. Database schema

- [x] 5.1 Define `products` in `src/db/schema.ts`: id, title, type, `spec_json`, threshold amount in minor units, threshold scope, currency, status defaulting to active, created-at
- [x] 5.2 Define `price_points`: id, product reference, timestamp, source, url, price in minor units, currency, raw title — **plus `bundle_count`, so a later rule change cannot silently rewrite history**
- [x] 5.3 Define `matches`: id, product reference, source, url, last-seen, decision — with a unique constraint on product plus url so deduplication is enforced by the database, not by convention
- [x] 5.4 Define `review_items`: id, product reference, candidate JSON, question, status defaulting to open, created-at
- [x] 5.5 Define `alerts`: id, product reference, price-point reference, sent-at, channel
- [x] 5.6 Add foreign key references between every child table and `products`

## 6. Connection

- [x] 6.1 Implement `src/db/index.ts` opening the database and applying `journal_mode = WAL` and `busy_timeout` before exporting the handle
- [x] 6.2 Export a single configured instance — no factory function, so no consumer can construct an unconfigured connection — **implemented as a lazy cached accessor `getDb()` rather than an eager `const`: an eager singleton opened `data/app.db` as a side effect of merely importing the module, including during test runs. `openDatabase()` is exported for tests and always applies the pragmas, so an unconfigured connection remains unobtainable**
- [x] 6.3 Ensure the `data/` directory is created on first connection if absent, so a fresh clone does not fail on a missing path
- [x] 6.4 Test that the opened connection reports write-ahead logging as its journal mode
- [x] 6.5 Test that a read succeeds while a write transaction is open on a second connection to the same file

## 7. Migrations

- [x] 7.1 Generate the initial migration and commit the generated files under `drizzle/`
- [x] 7.2 Add `src/db/migrate.ts` for programmatic migration, used by tests to build a schema in a temporary location
- [x] 7.3 Test that applying all migrations to a non-existent database file produces every required table
- [x] 7.4 Test that applying migrations to an already-migrated database completes without error

## 8. Persistence behaviour

- [x] 8.1 Test that a validated spec stored as a product reads back as an equal spec
- [x] 8.2 Test that selecting active products excludes paused ones
- [x] 8.3 Test that recording the same offer twice appends two price points rather than overwriting
- [x] 8.4 Test that a price point retains the offer title exactly as published
- [x] 8.5 Implement and test match upsert: a known product-plus-url updates last-seen and leaves the decision intact, and creates no second row
- [x] 8.6 Test that a previously rejected offer stays rejected when seen again
- [x] 8.7 Test that a review item is stored open and disappears from outstanding questions once resolved
- [x] 8.8 Test that a sent alert is recorded and that prior-alert lookup answers from storage alone
- [x] 8.9 Test that 498.00 € stored is the integer 49800 and reads back exactly, and that no per-unit amount is written

## 9. Wire up price-unit-resolution

- [x] 9.1 Replace the placeholder `UnitResolutionInput` quantity source with the real `ProductSpec`, keeping the resolution logic untouched — **added `resolveOfferForSpec(spec, offer)` and `meetsSpecThreshold(spec, resolution)` alongside the existing narrow input rather than replacing it, because 9.2 requires the 50 existing tests to pass unchanged. Keeping the narrow entry point also lets the rules stay testable without constructing a whole specification**
- [x] 9.2 Confirm the existing 50 unit-resolution tests still pass unchanged — behaviour must not move
- [x] 9.3 Add a test resolving an offer against a real winter-tyre `ProductSpec` end to end, asserting the total-scope comparison uses the spec's quantity

## 10. Seed data

- [x] 10.1 Add `src/db/seed.ts` inserting the mockup example products: the winter-tyre category, the Sony concrete product, the paused LEGO product
- [x] 10.2 Give the winter-tyre product a plausible price history so a chart has something to draw
- [x] 10.3 Add one open review item matching the Continental load-index example from the design documents
- [x] 10.4 Mark seed data clearly as development-only and make the script safe to re-run

## 11. Close out

- [x] 11.1 Confirm `pnpm test` and `pnpm typecheck` pass with no live network access
- [x] 11.2 Update `CLAUDE.md`: record that the database and spec exist, the integer-minor-units decision, and that `better-sqlite3` forbids the Edge runtime on any route touching the database
- [x] 11.3 Record in `openspec/changes/verify-serp-and-price-unit/design.md` that the money-representation open question is now settled, and where
- [x] 11.4 Run `openspec validate datenmodell-und-produkt-spec --type change --strict` and resolve any findings
