## Why

The run summary exists, is careful, and disappears.

`runPipeline` collects failures instead of throwing, on the explicit grounds that a scheduled run has nobody watching. That trade is only sound because the worker prints every failure with its product and query — and printing is where it ends. Nothing is stored. Close the terminal, or run the worker under a service manager whose log nobody opens, and the reasoning inverts: careful error collection becomes a quieter form of swallowing. The project's own notes say so.

The consequence is not hypothetical. A worker whose `SERPAPI_KEY` expired keeps starting on schedule, fails every query, writes nothing, and looks exactly like a period with no price movement. Every screen shows stale data with no indication that it is stale.

Two requirements already on the books cannot be met today:

- **`ui-shell` — "Last run known":** *when a previous run has been recorded, the indicator shows when it happened.* Nothing records runs, so the shell hardcodes „Kein Worker läuft. Daten stammen aus dem Seed." That string was honest when there was no worker. There is one now, and it is displayed while the worker is running — a fabricated system state, which is the one thing the UI conventions single out as forbidden.
- **`scheduling` — "Every run reports what it did":** the report reaches a terminal only.

## What Changes

- **A `runs` table**, written by the worker: when it started and finished, how many searches it spent, what it produced, and whether it completed.
- **A run row is written when the run starts, not when it ends.** A crashed or killed run must leave evidence. A row written only on success is absent in exactly the case worth seeing, and absence is indistinguishable from "the worker never started" — which is the failure this change exists to make visible.
- **A run that never finished is reported as interrupted, not as running.** Any row still open when a worker starts is closed as interrupted: only one worker is meant to run at a time, and a permanently "running" row would become the new fabricated state.
- **Failures are stored per failure**, not as prose in a column: product, query, message. Prose cannot answer "which product fails every night", and parsing it back is a defect shape this codebase has already shipped once.
- **The shell reports what was recorded**: the last run, when, and whether it failed. **BREAKING for the current shell copy** — the hardcoded „Suche inaktiv" string goes.
- **No „Nächste 18:00".** The schedule is known to the worker, not to the app, and a next-run time is a claim that a worker is alive — which nothing here establishes. The prototype shows it; that is exactly the fabrication the conventions name.
- **A run history screen is not part of this.** The shell indicator and the stored rows are; a screen listing runs is a separate question once there is something to list.

## Capabilities

### New Capabilities

- `run-history`: what a run records about itself, when it is written, how an unfinished run is distinguished from a running one, and what may be claimed from those rows.

### Modified Capabilities

- `scheduling`: the run report must survive the process, not only be printed. The startup and shutdown requirements gain the record they write.
- `data-persistence`: storage for runs and their failures, alongside the existing five entities.
- `ui-shell`: the worker status indicator reports recorded runs. Its "no worker exists yet" justification is now obsolete; what stays is the prohibition on inventing a state.

## Impact

- `src/db/schema.ts` — `runs` and `run_failures`; migration via `pnpm db:generate`.
- `src/db/mutations.ts` or a new `src/db/runs.ts` — opening, closing and interrupting a run.
- `src/worker/index.ts` — opens the row before `runPipeline`, closes it after; closes stale rows at startup. `src/worker/runtime.ts` keeps the decisions that need no clock.
- `src/lib/view/` — a worker-status view model; the shell is a client component and must receive plain props.
- `src/components/shell/Sidebar.tsx` — currently renders a fixed string. The sidebar is a client component with no data; the status has to arrive from the server-rendered layout.
- `src/db/seed.ts` — a seeded run, so the indicator has something to show before a worker is ever started.
- No new dependency, no API key, no search quota. `pnpm worker:once` exercises it end to end offline once a run is recorded.
