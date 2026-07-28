> **No API key needed to build or test.** A real run needs `SERPAPI_KEY`; without it the worker starts, warns, and reports a failure per product — which is itself worth seeing once.
>
> **This change either completes or undermines the pipeline's error handling.** `runPipeline` collects failures instead of throwing, because a background run has nobody watching. That only holds if something reads the summary — a worker that discards it makes the collection worse than throwing, because it looks deliberate.

## 1. Dependency and shape

- [x] 1.1 Add `node-cron` and ~~`@types/node-cron`~~ — **deviation:** only `node-cron` 4.6.0 was installed. It ships its own types; `@types/node-cron` is a stub for 3.x and would have shadowed the real ones. The plan predates v4.
- [x] 1.2 Record anything the install touches outside the project in `docs/system-changes.md` — the store figures were just corrected, keep them correct
- [x] 1.3 Add `src/worker/index.ts` as its own process entry point, **not** inside Next.js: a job tied to a request lifecycle stops exactly when a background watcher should be working
- [x] 1.4 Keep the cron wiring trivial and put every decision in a plain function, so the testable parts need no clock

## 2. Scripts and configuration

- [x] 2.1 Add `pnpm worker` (long-running) and `pnpm worker:once` (single run, then exit)
- [x] 2.2 Read the schedule from `WORKER_SCHEDULE`, defaulting to the plan's `0 6 * * *`
- [x] 2.3 Add it to `.env.example` with a note that frequency is the main lever on search-quota consumption
- [x] 2.4 Validate the expression at startup and refuse to start on a malformed one, naming the offending value

## 3. The run summary — the point of the change

- [x] 3.1 Add a `formatSummary` function taking a `RunSummary` and returning human-readable lines; keep it pure so it can be tested
- [x] 3.2 Report searches used, offers seen, price points, matches, review items and alerts
- [x] 3.3 List every failure with its product and, where applicable, its query
- [x] 3.4 Make a run that found nothing visibly different from one that never started — say searches were spent and nothing matched
- [x] 3.5 State when the budget was exhausted and name the products left unprocessed, so a truncated run is never mistaken for a complete one
- [x] 3.6 Print the summary after **every** run, scheduled or single

## 4. Overlap prevention

- [x] 4.1 Guard the tick with an in-progress flag; a tick arriving during a run is dropped, not queued
- [x] 4.2 Report a skipped tick — repeated skips mean the schedule is too tight, and silence would hide that
- [x] 4.3 Release the guard in a `finally`, so a failed run does not block every later one
- [x] 4.4 Test the guard as a plain function: second call during the first is refused, and a later call succeeds

## 5. Startup validation

- [x] 5.1 Treat an unopenable database as fatal — report and do not schedule
- [x] 5.2 Treat a missing `SERPAPI_KEY` as a loud startup warning rather than fatal, so the worker can be started before it is fully configured
- [x] 5.3 Distinguish the two clearly in the output: "cannot work at all" versus "will fail until configured"
- [x] 5.4 Ensure no key, token or topic value appears anywhere in the startup output
- [x] 5.5 Test that a configuration report contains no secret values

## 6. Shutdown

- [x] 6.1 Handle interrupt and termination signals
- [x] 6.2 Stop at a product boundary rather than mid-product — a half-processed product has price points written and its alert never evaluated, which is invisible afterwards
- [x] 6.3 Close the database on the way out
- [x] 6.4 Report the shutdown, so a stopped worker is distinguishable from a crashed one
- [x] 6.5 Note the honest limit: the in-flight product still finishes, so shutdown is not instant

## 7. Tests

- [x] 7.1 Test `formatSummary` for a clean run, a run with failures, an empty run and a budget-exhausted run
- [x] 7.2 Test that the empty-run output cannot be confused with a run that never started
- [x] 7.3 Test that failures name their product and query
- [x] 7.4 Test the overlap guard in both directions
- [x] 7.5 Test schedule validation: valid expression accepted, malformed one rejected with the value named
- [x] 7.6 Test that startup output contains no secrets
- [x] 7.7 Do **not** add fake-timer tests for the cron wiring — they would mostly assert the fake. State the limit instead
- [x] 7.8 Confirm the suite still issues zero live requests

## 8. Prove it runs

- [x] 8.1 Run `pnpm worker:once` against the seeded database with an injected failing search, and confirm the summary reports one failure per product rather than a crash
- [x] 8.2 Run `pnpm worker` and confirm it starts, reports its schedule — **partly unverified:** start and schedule confirmed; **clean shutdown could not be triggered.** Node does not support `SIGTERM` on Windows and delivers `SIGINT` only on a real console Ctrl+C, which `kill -INT` from Git Bash does not produce. The attempt left the process running — no evidence of a defect, but none of correctness either. Recorded with a manual check in the findings.
- [x] 8.3 **Run `pnpm dev` and `pnpm worker` at the same time against the same SQLite file.** This is the arrangement WAL was configured for in the very first database change and has never actually happened — verify no "database is locked" appears
- [x] 8.4 Record the outcome of 8.3 in the findings, whichever way it goes

## 9. Close out

- [x] 9.1 Run `pnpm verify`
- [x] 9.2 Update `CLAUDE.md`: the worker exists, local operation is two terminals, the summary must be read, overlap is skipped not queued
- [x] 9.3 Replace the "still to come from Phase 9" command list in `CLAUDE.md` with what now exists
- [x] 9.4 Run `openspec validate worker-und-zeitplan --type change --strict`
