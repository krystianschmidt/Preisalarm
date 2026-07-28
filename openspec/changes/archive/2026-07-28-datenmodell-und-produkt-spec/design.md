## Context

The previous change built the two capabilities that sit at the outer edge of the system: fetching offers and working out what an offer's price covers. Both operate on values passed in from nowhere — `price-unit-resolution` currently takes a hand-rolled `UnitResolutionInput` with a `desiredQuantity` field, because the type that should supply it does not exist.

This change builds the centre: the specification object everything derives from, and the store both processes share. After it, the definition chat has a destination, the worker has a source, and the UI has something to render.

The architectural constraint that shapes most decisions here: **two processes, one file.** The Next.js app and the `tsx` worker are separate OS processes by design, sharing a single SQLite file. Everything about the connection, the write patterns, and the money representation follows from that.

## Goals / Non-Goals

**Goals:**

- A Zod-validated product spec that is impossible to store in an invalid state, and equally impossible to *read back* in one.
- One schema definition serving three consumers: runtime validation, the TypeScript type, and the LLM tool's JSON Schema.
- A shared connection that no consumer can obtain without WAL and a busy timeout.
- Five tables matching the concept's data model, with the deduplication semantics the pipeline will depend on.
- Settle the money-representation question the previous change deferred.
- Seed data matching the mockups, so the UI change has something real to render.

**Non-Goals:**

- The definition chat (Phase 5). This change produces the schema it will fill, not the conversation.
- The filter and pipeline (Phases 6–8). They consume these tables; they are not built here.
- Query helpers and repository abstractions beyond what the tests need. Premature until there are real call sites.
- Multi-user. The concept notes the model is cut so `userId` columns can be added later; adding them now would be speculative.
- Postgres migration paths. SQLite is the decision.

## Decisions

### Integer minor units for stored money, floats for derived values

The implementation plan specifies `real` columns for prices. This change stores integer cents instead.

*Why:* threshold comparison is an equality-sensitive boundary. The `price-unit-resolution` spec has a scenario where an offer of 240 € for two tyres against a 480 € threshold for four is **exactly** at the limit and must count as met. Float arithmetic makes that class of comparison undecidable in general — `0.1 + 0.2 !== 0.3` is the same defect at a different scale. Storage is where the drift compounds, because values are summed and re-read across runs.

The other half matters as much: per-unit values are **not** stored. A per-unit price is inherently fractional (100 € for three items is 33.333…), and `price-unit-resolution` already requires full precision with no rounding at that layer. Rounding it into cents to store it would violate that requirement. So the exact integer is the offer's own price, and per-unit stays a derived float computed at comparison time.

```
  stored          49800  (integer cents, exact)
       │
       ▼  ÷ bundleCount 4
  derived        124.50  (float, full precision, never persisted)
       │
       ▼  × desiredQuantity 4
  compared       498.00  vs threshold
```

*Alternative considered:* `real` columns as the plan specifies, with epsilon comparison at the boundary. Rejected — an epsilon is a tolerance someone has to pick, justify, and remember to apply at every comparison site. An integer needs none of that.

*Cost:* conversion at the storage boundary in both directions, and the plan's schema sketch is no longer copy-pasteable. Worth it.

### One schema definition, three consumers

`src/lib/spec.ts` holds the Zod schema. The TypeScript type is inferred from it, and the LLM tool's JSON Schema is derived from it.

*Why:* the implementation plan's Phase 5 hand-writes the JSON Schema as a second copy of the spec — the two are already visibly drifting in the document itself. Two definitions of the same shape drift silently and fail asymmetrically: the model happily produces a field the validator rejects, and the failure surfaces as a confusing chat loop rather than a type error.

*Which invariant this protects:* *the spec is the single source of truth*. It cannot be, if there are two of it.

*Alternative considered:* hand-written JSON Schema with a test asserting the two agree. Rejected — a test that compares two hand-maintained artifacts tells you they diverged, but only after someone edits one.

### Validation on read, not just on write

`parseSpec` validates when loading from the database, and every read path goes through it.

*Why:* the stored blob is `spec_json`, a text column. It survives schema changes, hand edits during debugging, and specs written by an older version of the code. "It was valid when we wrote it" is an assumption with a shelf life. Validating on read means a stale spec fails at load with a field name, instead of producing an unexplained matching result three layers down.

*Which invariant this protects:* *on doubt, ask — never decide silently.* A malformed spec silently producing bad matches is exactly the silent-wrong-answer failure the project rejects everywhere else.

*Cost:* validation on every load. Irrelevant at this scale — single user, a handful of products.

### Connection settings live in the connection module

`src/db/index.ts` exports an already-configured database handle. Nothing else opens the file.

*Why:* WAL and `busy_timeout` are per-connection, not per-database. A second connection opened elsewhere without them reintroduces "database is locked" while the configured connection sits right there looking correct. Making the module the only source removes the possibility rather than documenting against it.

*Alternative considered:* a `createConnection()` factory each consumer calls. Rejected — a factory is an invitation to call it with different arguments.

### Specs stored serialized, not decomposed into columns

`products.spec_json` holds the whole specification as text, with only the few fields needed for querying (title, type, threshold, status) lifted into columns.

*Why:* the spec is a nested, evolving shape with two variants and open-ended attribute maps. Decomposing it into a relational model means a migration every time the definition chat learns a new slot, and joins to reconstruct an object that is always used whole. The lifted columns exist precisely because the worker filters on status and the list view sorts on threshold — those are the only fields ever queried independently.

*Cost:* no SQL-level querying inside a spec. Acceptable: the only consumer that inspects spec internals is the matching pipeline, which loads the whole product anyway.

### `matches` keyed on product plus URL

Deduplication uses the offer URL, not the merchant name or the title.

*Why:* the URL is the only field in `RawOffer` that plausibly identifies the same offer across runs. Merchant names vary in formatting, and titles change when a merchant edits a listing. This is also the mechanism behind the alert-dedup invariant — without stable identity, a daily run re-reviews and re-alerts the same offer forever.

*Risk:* SerpApi URLs may carry tracking parameters that vary per request, which would defeat the key entirely. Unverifiable until a fixture is captured — see Risks.

## Risks / Trade-offs

**Offer URLs may not be stable across runs** → If SerpApi returns redirect URLs with per-request tokens, keying `matches` on URL silently degrades to no deduplication: every run creates new matches, re-queues reviews, and re-fires alerts. Mitigation: the schema is correct either way; only the key extraction changes. Add a normalization step at the point of use, and confirm against a real fixture as soon as one exists. Flagged in the previous change's findings document as an explicit question.

**`better-sqlite3` is a native module** → It compiles on install, needs a toolchain, and breaks on Node version changes. It also cannot run in an Edge runtime, which constrains every future API route touching the database. Mitigation: pin the Node version via the existing `engines` field; `pnpm rebuild better-sqlite3` after a Node upgrade. The Edge constraint is recorded in CLAUDE.md and must be repeated on the route change.

**Integer cents leak into presentation** → A value of `49800` rendered without conversion is a spectacular UI bug. Mitigation: conversion helpers live beside the schema, and no raw stored amount crosses into a UI-facing type. This is a real ongoing tax of the decision, not a one-off.

**Zod-to-JSON-Schema conversion may not cover every construct** → Refinements and transforms have no JSON Schema equivalent, so a validator rule can exist that the model is never told about. Mitigation: keep the spec schema structurally plain — no transforms, no cross-field refinements beyond what the threshold needs — and test that a tool-schema-conforming object passes validation.

**Seed data drifting from the mockups** → Seed values duplicate the example products in the design documents. Mitigation: seeds are development-only and clearly marked; they are illustrative, not a contract.

## Migration Plan

Greenfield: no existing database, nothing to migrate from. The first `db:generate` produces the initial migration; `db:migrate` applies it to a fresh file under `data/`.

Rollback is deleting `data/app.db` and re-running the migration — there is no production data. Committed migration files mean the schema is always reproducible from the repository.

The one operational note: `data/` is gitignored, so a fresh clone has no database until `db:migrate` runs. The seed script exists to make that first run useful rather than empty.

## Open Questions

- **Should `price_points` store the resolved bundle count and per-unit price alongside the raw price?** Recomputing on read keeps one source of truth, but means a historical chart re-derives resolution for every point, and a later change to the resolution rules would silently rewrite history. Storing it freezes the interpretation at measurement time. Leaning toward storing the bundle count but not the per-unit price — decide when the pipeline change makes the read pattern concrete.
- **Does a spec need a version field?** Validation on read catches a stale spec but cannot migrate it. A version would allow upgrading old specs in place. Deferred until the definition chat exists and the shape actually starts moving.
- **What identifies an offer if URLs turn out to be unstable?** Merchant plus normalized title is the fallback, but title normalization is its own small problem. Blocked on a real fixture.
