## Context

`runPipeline` returns a `RunSummary`: searches used, offers seen, records created per kind, duplicates skipped, alerts sent, whether the budget was exhausted, which products went unprocessed, and a `RunFailure[]` carrying product, optional query and message. `src/worker/runtime.ts` formats it; `src/worker/index.ts` prints it. Nothing persists.

The database has five entities and no notion of a run. The pipeline's own comment about "once per run" deduplication says so explicitly — the rule is run-scoped and the database has no concept of a run, which is why that deduplication lives in a `Set` rather than an index. **That stays true.** This change records what a run *did*; it does not give the pipeline a run identity to key writes on.

`src/components/shell/Sidebar.tsx` is a client component (it uses `usePathname` for active-route highlighting) and renders a fixed `WorkerStatus`. Its comment says "There is no worker yet" — written before `src/worker/` existed. `AppShell` above it is a server component, but the root layout is not dynamic, and `pnpm build` currently prerenders `/_not-found` statically.

## Goals / Non-Goals

**Goals:**

- A run leaves evidence that outlives the process and the terminal.
- A run that crashed is distinguishable from one that succeeded and from one still going.
- "Which product fails every night" is answerable.
- The shell stops asserting a state it does not know.

**Non-Goals:**

- **A run history screen.** The rows and the indicator are enough to stop the fabrication; a screen listing runs is worth building once there are runs worth listing.
- **A next-run time.** See the decision below.
- **Giving the pipeline a run id to key writes on.** The "once per offer per run" rule is deliberately not a database constraint, and adding a run id would invite making it one — which would be wrong across runs, where appending is exactly right.
- **Retention or pruning.** One daily run is 365 rows a year in a local SQLite file.

## Decisions

### The row is written when the run starts

`openRun` inserts before `runPipeline` is called; `closeRun` fills in the outcome afterwards.

*Alternative rejected:* writing one complete row at the end. Simpler, and absent in exactly the case worth seeing. A run killed mid-way, an unhandled crash, a machine that slept — each leaves nothing, and "no row" is indistinguishable from "the worker never started". The entire point of this change is that a silently non-working worker looks identical to a quiet market.

*Protects:* the reason `runPipeline` collects failures instead of throwing. That trade assumes something reads the outcome; a record that only exists when things went well does not.

### An unfinished row is closed as interrupted at the next startup

A worker starting up marks any row still open as `interrupted`, before scheduling anything.

*Alternative rejected:* leaving it open and letting the UI infer staleness from age. That needs a threshold — how long is too long? — and the threshold is wrong for every schedule but the one it was picked for.

*Alternative also rejected:* a heartbeat column updated during the run. It would let the UI distinguish "running now" from "died", which is genuinely more information, and it costs a write loop and a staleness threshold to interpret. The overlap guard already establishes that one worker runs at a time; startup is a moment when we *know* nothing else is in flight.

*Known limit:* two workers started deliberately would have the second close the first's row. The overlap guard is in-process and never claimed otherwise. Worth a line in the findings, not a lock.

### Failures get their own table

`run_failures` with product id, title, optional query and message — one row per failure.

*Alternative rejected:* a JSON column on the run. It stores the same bytes and answers no question. "This product has failed on eleven of the last twelve runs" is the observation that turns a log into a diagnosis, and it needs rows.

*Protects:* the same principle as `review_items.reason_rule` — prose cannot be grouped or compared, and parsing it back is a defect this codebase has already shipped once.

The product **title is copied onto the failure**, not only referenced. A failure often concerns a product that was then deleted; a row that cannot name what failed is barely a record. Same argument as the alert history storing what it compared.

### The shell shows the last run, and says nothing about the next one

The indicator reports when the last run finished and how it went. It does not compute a next fire time.

*Alternative rejected:* deriving it from `WORKER_SCHEDULE`, which the app can read from the environment. The cron expression says when a *running* worker would next fire. Nothing in the app establishes that a worker is running — and a stopped worker's next-run time is precisely the reassuring falsehood the prototype shows and the conventions forbid.

*Protects:* "Do not fabricate system state." The current hardcoded „Kein Worker läuft" violates it from the other side, which is how it survived this long: an understatement reads as caution rather than as a claim.

### The root layout becomes dynamic, and a missing database is not fatal to it

`export const dynamic = "force-dynamic"` on the root layout; the read is wrapped so a failure renders an unknown state rather than breaking every screen.

*Alternative rejected:* leaving the layout static and fetching the status client-side. It adds a route handler and a loading state to a line of text, and puts a database read behind an endpoint that exists for one caller.

*Alternative also rejected:* leaving it static and hoping. `/_not-found` prerenders today; a database read in the layout would run at build time, where `better-sqlite3` would open a file that need not exist. The build is where server/client and runtime mistakes surface in this project, and this one would surface as a broken build rather than a wrong page — but only after being written.

*Trade-off accepted:* nothing in this app was static except the 404, so the loss is one prerendered page.

### `runtime.ts` keeps the decisions, `index.ts` keeps the wiring

Which rows to close, how to summarise an outcome into a stored shape, and how to describe a run's state stay pure functions in `src/worker/runtime.ts`.

*Alternative rejected:* putting the database calls there too. The existing split exists because cron wiring is verified by running it and everything else is verified by tests; a module that opens a database is neither.

## Risks / Trade-offs

**The run row is a second place the outcome lives** → the printed summary and the stored row could disagree. Mitigated by deriving both from the same `RunSummary` value, with the stored shape produced by one function.

**A crash between `openRun` and `closeRun` leaves an interrupted row that was actually fine** → possible in principle: the pipeline finished and the process died before the update. It costs one row that overstates the problem, which is the safe direction and the same trade the alerting layer already accepted between sending and recording.

**The indicator becomes a second thing to keep honest** → it reads only stored rows and derives no state from configuration, so the failure mode is "shows nothing" rather than "shows something wrong".

**`pnpm db:seed` must write a run** or the indicator's first impression is an empty state that looks like the old fabrication in a new font. Seeded as a completed run with one failure, so both branches are visible before a worker is ever started.

## Migration Plan

Additive: two new tables, nothing existing changes shape.

1. `runs` and `run_failures` in `src/db/schema.ts`; `pnpm db:generate`, `pnpm db:migrate`.
2. Open/close/interrupt helpers with tests, before the worker touches them.
3. The worker writes them. `pnpm worker:once` is the proof.
4. The view model and the shell last, so the indicator is never showing a column that does not exist yet.

Rollback is dropping both tables; nothing reads them but the indicator, which falls back to the unknown state it already has to handle.
