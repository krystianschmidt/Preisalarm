## Context

`runs` carries start, finish, an explicit `outcome` (`completed` / `interrupted`, null while in progress) and the counts a completed run produced. `run_failures` carries one row per failure with the run, the product id, the product's title copied at write time, an optional query and a redacted message.

`src/db/runs.ts` reads singular: `selectLatestRun`, `countRunFailures(runId)`, `selectRunTotals` (the aggregate the settings screen shows as a floor). The sidebar's `loadWorkerStatus` describes the last run in one line and is the only consumer.

The seed writes two runs — one completed with a failure, one interrupted — and the sidebar deliberately shows the completed one, because that is the state real operation produces.

`run-history` already forbids inferring anything the records do not establish, and requires an aggregate to carry the period it covers.

## Goals / Non-Goals

**Goals:**

- "Which product fails every night" is answerable from the screen.
- An interrupted run is distinguishable from a run that found nothing.
- Nothing is claimed that the records do not establish.

**Non-Goals:**

- **Acting on a run.** Re-running, retrying, dismissing. A run is a past fact, and the response to a failing product is to fix the product — which the review queue and the specification editor already exist for.
- **A success rate or a trend.** The records begin whenever the table was created. A percentage over an arbitrary, unstated window is the shape this project has now refused three times.
- **Live updates.** The worker is a separate process; the page is read at request time like every other.
- **Pagination or filtering.** One daily run is 365 rows a year, and the interesting ones are at the top. Adding either now is interface for a problem nobody has.

## Decisions

### Recurrence is a first-class part of the screen, not a by-product of the list

Alongside the run list, the screen groups failures by product and shows how often each has failed across the records.

*Alternative rejected:* a plain reverse-chronological list of runs, each with its failures. It is the obvious shape and it answers the wrong question — the reader would have to open twelve entries and remember. The failures table exists in normalised form *because* of that question; a screen that ignores it makes the table's shape pointless.

*Protects:* the reason `run_failures` is rows rather than a serialized list on the run.

### An interrupted run shows no counts, not zero counts

Its numeric columns render as absent, with the outcome as the explanation.

*Alternative rejected:* rendering nulls as zeros. Identical arithmetic, opposite meaning: an interrupted run spent searches nobody counted, and zero would state that it spent none. The settings screen already refuses this for the same figures.

*Consequence:* the run list has two visually different row shapes. That is the point — they are two different facts.

### A failure names its product whether or not the product still exists

The stored title is what renders. A link appears only when the product id still resolves.

*Alternative rejected:* linking by id regardless. A link to a deleted product is a dead end presented as an offer, and this project has already fixed one of those.

*Alternative also rejected:* hiding failures whose product is gone. They are the record of what the worker did, and a deleted product is often deleted *because* it kept failing — removing exactly those entries would erase the evidence for the decision.

### The sidebar links here rather than gaining a navigation entry

The existing status block becomes the way in.

*Reason:* the sidebar's entries are the product's main surfaces, and a run log is a diagnostic. The status block already says a run happened and currently leads nowhere, which is the smaller and truer gap. A navigation entry can be added later if the screen turns out to be visited on purpose rather than followed from a symptom.

*Open:* if the change ends up wanting an entry anyway, it is one line — but it should be decided by having used the screen, not before.

### No figure covers a period the records do not

Counts are stated with how many runs they were drawn from, and the date the records begin.

*Reason:* the same rule `run-history` already carries for aggregates, applied to the screen that shows the most of them. "Failed 11 times" is meaningless without "out of 12 recorded runs, since 12 July".

## Risks / Trade-offs

**Two panels answering nearby questions** — a run list and a per-product failure summary — could read as duplication. Mitigated by them answering genuinely different questions: one is "what happened", the other "what keeps happening". If the second turns out to be the only one anyone reads, that is worth knowing and recording.

**A long failure message in a table** → the message is redacted at write time but not length-limited. It is a provider error string; if it is unreadable in a row, it belongs in a detail line under the entry rather than truncated into something misleading.

**The screen makes the worker look worse than it is** → without a key every run fails every query, so the seed and any real run will be full of failures. That is accurate, and it is the state the settings screen now also reports. Nothing here should soften it.

## Migration Plan

No schema, no migration — the tables exist and are populated.

1. Plural reads in `src/db/runs.ts`, with tests, before any UI.
2. The view model, including the per-product recurrence grouping.
3. The screen, then the sidebar link — so the link never leads to a page that is not there.
4. Walk against the seed, which contains both outcomes and one failure.

Rollback is removing the route and the link; the reads are additive.
