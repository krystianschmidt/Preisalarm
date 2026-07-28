## Why

The pipeline can process every active product end to end, and nothing ever calls it. A price watcher that only runs when someone types a command is not a price watcher — the entire value of the product is that it checks while the user is not thinking about it.

This is also the change that decides whether the pipeline's failure isolation is a feature or a liability. `runPipeline` deliberately collects failures into a summary instead of throwing, on the grounds that a background run has nobody watching and a thrown error is indistinguishable from a run with nothing to do. That reasoning only holds **if something reads the summary**. A worker that discards it turns careful error collection into a quieter form of swallowing — worse than throwing, because it looks deliberate.

Two further problems appear only once a scheduler exists:

**Two processes, one SQLite file, for the first time under load.** WAL and `busy_timeout` were configured in the very first database change and tested with two connections in one process. A long-running worker writing while the Next.js app reads is the arrangement they were chosen for, and it has never actually happened.

**A run that outlives its interval.** Nothing prevents a second scheduled run from starting while the first is still going. Two concurrent runs would double-spend the search budget, race on review-item deduplication, and potentially alert twice for the same price point.

## What Changes

- Add `src/worker/index.ts`: a `node-cron` scheduler in its own process, deliberately not inside Next.js so it is not tied to a request lifecycle.
- Add `pnpm worker` (long-running) and `pnpm worker:once` (single run, then exit) — the latter being the main manual test path the implementation plan calls for.
- **Print the run summary** after every run: searches used, offers seen, records created, and every failure with its product and query. This is what makes the pipeline's collected failures visible rather than swallowed.
- Prevent overlapping runs: a run still in progress when the next tick fires causes the tick to be skipped and noted, not queued.
- Make the schedule configurable through the environment, with the plan's daily default, so changing frequency does not require editing code.
- Exit cleanly on interrupt: finish or abandon the current run predictably and close the database rather than being killed mid-write.
- Report the search budget honestly — a run that stopped at the ceiling must say so, or a truncated run looks like a complete one.
- Fail loudly at startup when configuration is missing, rather than running daily and quietly finding nothing.

Not in scope: the AI definition chat, the review screen, retry policies, and any change to what the pipeline itself does. The worker schedules and reports; it decides nothing.

## Capabilities

### New Capabilities

- `scheduling`: Running the pipeline unattended. Covers the schedule and its configuration, single-run mode, overlap prevention, what a run must report and to where, startup validation, and shutdown behaviour.

### Modified Capabilities

None. The worker calls `runPipeline` and changes no requirement of `search-pipeline` or any other capability.

## Impact

- **New dependencies**: `node-cron` and `@types/node-cron`, both named in the implementation plan.
- **New code**: `src/worker/index.ts` plus tests. The schedule loop is thin; the testable parts are overlap prevention, summary formatting and startup validation, all of which are extracted so they can be tested without waiting for a clock.
- **New environment**: a cron expression with the plan's `0 6 * * *` default.
- **Operational shape**: local use becomes two terminals against one SQLite file — `pnpm dev` and `pnpm worker` — which is the arrangement WAL was configured for in the first place and which this change exercises for real.
- **Quota**: the worker inherits the pipeline's per-run ceiling and adds none of its own. A second budget check here would be a second place the rule lives.
- **Testing**: the scheduler itself is barely testable without a clock, and that limit is stated rather than papered over with fake timers that prove little.
- **No API keys required to build or test.** A real run needs `SERPAPI_KEY`; without it the worker starts, runs, and reports the failure per product — which is itself worth verifying.
