## Why

Nothing in this project can be stored yet, and the object the whole product revolves around — the product spec — exists only as prose in `docs/`. Every remaining phase is blocked on both: the definition chat has nowhere to write its result, the worker has nothing to read, the price history has nowhere to accumulate, and the review queue has no table.

Two concrete failure modes make this worth doing carefully rather than quickly.

**An unvalidated spec fails in the worst possible place.** The definition chat's output arrives as LLM tool input — arbitrary JSON shaped like a spec but not guaranteed to be one. A spec missing `searchQueries` or carrying a `priceThreshold` without a `scope` will not fail when it is saved; it will fail at 06:00 in a background worker with no user present, or worse, will not fail at all and will silently match the wrong offers. Validating at the boundary, on write *and* on read, turns that into an immediate, legible rejection.

**Two processes on one SQLite file without WAL means "database is locked".** The Next.js app and the worker share a single file by design. In SQLite's default rollback-journal mode a writer blocks all readers, so a worker run and a page load colliding produce a hard error rather than a wait. This is documented as a known trap in the implementation plan and costs one line to prevent — but only if that line exists before anything else opens the database.

## What Changes

- Add Drizzle ORM with `better-sqlite3`, a `drizzle.config.ts`, and generated migrations under `drizzle/`.
- Add `src/db/schema.ts` defining the five entities from the concept: `products`, `price_points`, `matches`, `review_items`, `alerts`.
- Add `src/db/index.ts` opening the database with `journal_mode = WAL` and a `busy_timeout`, so the app and the worker can share the file. **No consumer may construct its own connection.**
- Add `src/lib/spec.ts`: the Zod schema for the product spec, the inferred `ProductSpec` type, and `parseSpec` / `serializeSpec` helpers that validate on every crossing of the storage boundary.
- Derive the LLM tool's JSON Schema from the same Zod definition rather than hand-writing a second copy, so the definition chat in a later change cannot drift from what the database accepts.
- Store monetary amounts as **integer cents**, departing from the implementation plan's `real` columns. Derived per-unit values stay full-precision floats and are never persisted.
- Wire `price-unit-resolution` to consume a real `ProductSpec` instead of the narrow placeholder input it takes today. Behaviour is unchanged — this is the type finally existing.
- Add npm scripts `db:generate`, `db:migrate`, `db:studio`, and seed a small development dataset matching the mockups' example products so later UI work has something to render.

Not in scope: the definition chat itself, the deterministic filter, the pipeline, the worker, and all UI. This change gives them somewhere to put things.

## Capabilities

### New Capabilities

- `product-spec`: The tracked-product specification — its field set, validation rules, defaults, and the guarantee that an invalid spec never reaches storage or the matching pipeline. Also covers serialization to and from the stored representation, and derivation of the LLM tool schema from the same definition.
- `data-persistence`: The SQLite store shared by the app and the worker. Covers the five entities and their relationships, the connection contract (WAL, busy timeout, single shared connection), migration workflow, and the monetary-amount representation.

### Modified Capabilities

None. `price-unit-resolution` gains a real spec type in place of its placeholder input, but no requirement of that capability changes — the behaviour it specifies is identical.

## Impact

- **New code**: `src/db/schema.ts`, `src/db/index.ts`, `src/db/migrate.ts`, `src/db/seed.ts`, `src/lib/spec.ts`, `drizzle.config.ts`, plus tests.
- **New dependencies**: `drizzle-orm`, `better-sqlite3` (runtime); `drizzle-kit`, `@types/better-sqlite3` (dev). `better-sqlite3` is a **native module** — it compiles on install and must never run in an Edge runtime, which constrains every future API route that touches the database.
- **New directories**: `drizzle/` for generated migrations (committed), `data/` for the database file (gitignored, already covered).
- **Existing code**: `src/lib/price/unit.ts` swaps its placeholder input type for `ProductSpec`. No logic change.
- **Documentation**: settles the money-representation question left open in `openspec/changes/verify-serp-and-price-unit/design.md`.
- **Downstream contracts**: every later change reads and writes through `src/db/index.ts` and treats `ProductSpec` as validated only after `parseSpec`. The stored `spec_json` is the single source of truth for search queries, matching, alerting, and UI.
- **No API keys or quota required.** This change is fully implementable and testable offline.
