## Context

`runPipelineForProduct` loops the specification's search queries, and for each query loops the offers it returned. `handleOffer` runs per occurrence and writes a price point unconditionally on the accept path. Nothing connects the two loops, so an offer returned by three queries is written three times.

The shape is deliberate elsewhere and correct there: `upsertMatch` is idempotent through a unique index on `(product_id, url)`, and price points are append-only on purpose, because the sequence *is* the history. The defect sits exactly in the gap between "append-only across runs" (right) and "append per sighting" (wrong).

Two facts constrain the fix. `now` is read **once per product run** and shared by every write, so duplicates carry identical timestamps — the run is already a unit as far as the data is concerned. And `matchesRecorded` counts `outcome.match`, which is set on every occurrence even though `upsertMatch` writes one row; the summary is wrong independently of the storage.

## Goals / Non-Goals

**Goals:**

- One price point per offer per run.
- The skip is visible in the run summary.
- Summary counts describe rows written.
- No schema change.

**Non-Goals:**

- **Cross-run deduplication.** Two measurements on two days are two measurements. The existing requirement stays true.
- **Backfilling existing rows.** The only duplicates live in the development database, which `db:seed` wipes. No real run has ever happened.
- **Deduplicating the provider's own results.** If a single query returns the same offer twice, the same mechanism catches it — but that is a side effect, not a claim about the provider.

## Decisions

### A run-scoped set in the pipeline, not a database constraint

`runPipelineForProduct` holds a `Set` of keys for offers it has already recorded, and passes it to `handleOffer`.

*Alternative rejected:* a unique index on `(product_id, url, timestamp)`. It reads as the stronger guarantee and is the wrong tool. The rule is "once per run", and the database has no concept of a run — the index would only work because `now` happens to be shared across a product's writes, which is an implementation detail of the caller, not a property of the schema. It would also make a legitimate second measurement fail if two runs ever landed in the same second, and it cannot express the URL-less case at all.

*Alternative also rejected:* querying the database before each insert. One round trip per offer to answer a question the loop already knows the answer to.

*Protects:* "the pipeline is the only component that spends quota" stays true — this adds no reads and no writes, only skips.

### The key is the URL, falling back to merchant and title

`url` when present, otherwise `merchant|rawTitle`.

*Alternative rejected:* URL only, leaving URL-less offers to duplicate. It would leave the defect half-fixed for the offers least likely to be noticed, and the reason `matches` refuses them does not apply here: `matches` needs an identity that survives *between* runs, where a title is far too weak. Within one run, from one provider, the same merchant and the same title is the same offer.

The weaker key is deliberately confined to the run and MUST NOT be reused as a persistent identity.

### Skips are counted and printed

`RunSummary` gains `duplicatesSkipped`; the worker prints it when non-zero.

*Alternative rejected:* skipping silently. The behaviour being introduced is *not writing something*, which is invisible by construction — and this whole defect survived ten changes because nothing said it was happening. A count also gives the number a meaning: consistently high means the queries overlap so much that the extra ones are buying little, which is a quota observation the run summary is the right place for.

### `matchesRecorded` counts rows, not occurrences

`outcome.match` is set only when the match is written for the first time in this run.

*Alternative rejected:* leaving it. The summary is the only evidence a scheduled run leaves; that is the argument the pipeline uses for collecting failures instead of throwing. A count that overstates by the query multiple undermines the same argument.

## Risks / Trade-offs

**The same offer at two prices in one run** → possible if a merchant changes a price between two queries seconds apart. The first is recorded, the second skipped. Accepted: the two are seconds apart, choosing the first is as defensible as choosing the last, and recording both would misrepresent one observation as two.

**A merchant listing two genuinely different products under an identical title with no URL** → the fallback key merges them, and one loses its price point for that run. Vanishingly unlikely, confined to one run, and the alternative — leaving URL-less offers duplicating — is a certain problem rather than a hypothetical one.

**The set grows with the offers of one product** → bounded by the provider's page size times the query count, so tens of entries. Not a concern; noted so nobody wonders later.

**`review:check`'s output changes** → it currently prints "3 Preispunkte" and a note explaining the duplication. Both go. The script's assertion tightens from "at least one" to "exactly one", which is the point.

## Migration Plan

None. No schema change, no data change, no configuration.

The development database holds duplicates from earlier `review:check` runs; `pnpm db:seed` clears them and is already the prerequisite for that script.
