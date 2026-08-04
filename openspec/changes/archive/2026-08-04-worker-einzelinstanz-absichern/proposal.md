## Why

The worker prevents overlapping cron ticks only inside one process. A second worker process can therefore spend the scarce search budget twice and, during startup recovery, mark the first worker's still-running record as interrupted; this already became a practical risk when a detached worker child process remained alive.

## What Changes

- Establish exclusive worker ownership before stale-run recovery, scheduling, or an immediate `--once` run may begin.
- Refuse a second live worker with a clear German startup message and a failing exit status, without opening, closing, or otherwise changing run records.
- Reclaim ownership left behind by a process that is demonstrably no longer alive, then perform the existing interrupted-run recovery.
- Release ownership on normal one-shot completion, fatal startup after acquisition, and handled shutdown; keep crash recovery safe when orderly cleanup cannot run.
- Keep the existing in-process run guard for overlapping ticks within the owning scheduled worker.
- Cover acquisition, contention, stale-owner recovery, cleanup, and the ordering relative to run recovery with deterministic tests that make no provider calls.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `scheduling`: Require at most one live worker process per project database and define visible refusal and ownership-release behaviour.
- `run-history`: Permit stale open runs to be marked interrupted only after exclusive worker ownership is established, so a live run cannot be rewritten by another process.

## Impact

- Worker startup and shutdown wiring in `src/worker/index.ts`.
- Testable ownership/locking logic in the worker runtime area and its focused tests.
- A singleton ownership row in the local SQLite database, including its schema migration; it contains no credentials and the database remains gitignored.
- `scheduling` and `run-history` specifications and the worker-operation finding.
- No search, matching, alerting, UI, or public API contract changes; no live provider request is needed.
