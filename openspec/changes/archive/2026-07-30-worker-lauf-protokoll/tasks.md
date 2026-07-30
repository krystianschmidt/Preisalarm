> **No API key, no search quota.** `pnpm worker:once` with no `SERPAPI_KEY` produces a run that fails every query — which is exactly the state this change exists to make visible, so the unhappy path is the easy one to test here.
>
> **The one thing that must not be got wrong** is writing the record at the *start*. A row written only on success is missing in precisely the case worth seeing, and "no row" is indistinguishable from "the worker never started" — the failure this whole change is about. Verify it by killing `pnpm worker` mid-run and looking for the open row.
>
> **Second, smaller trap:** the root layout is not dynamic today and `/_not-found` prerenders. A database read in the shell would run at build time. Expect `pnpm build` to be the thing that tells you.

## 1. Storage

- [x] 1.1 Add `runs` to `src/db/schema.ts`: started/finished, an explicit outcome value (`completed` / `interrupted`), the counts from `RunSummary`, `budget_exhausted`
- [x] 1.2 Make the outcome an explicit column, not inferred from a missing finish time — absence answers "did it finish", not "why not"
- [x] 1.3 Add `run_failures`: run reference with cascade, product id, **product title copied**, optional query, message
- [x] 1.4 No cascade from `products` to `run_failures` — a failure must outlive the product it names
- [x] 1.5 `pnpm db:generate`, `pnpm db:migrate`; both processes read this file, so restart anything running
- [x] 1.6 Extend the cascade test: deleting a product leaves its recorded failures intact, deleting a run takes its failures

## 2. Opening, closing, interrupting

- [x] 2.1 `openRun(db)` — inserts before any work, returns the id
- [x] 2.2 `closeRun(db, id, summary)` — completes the existing row; must not insert a second
- [x] 2.3 `interruptStaleRuns(db)` — closes anything left open, returns how many. Called at startup, before scheduling
- [x] 2.4 One function turns a `RunSummary` into the stored shape, so printed and recorded cannot disagree
- [x] 2.5 Failures written with their run, product title copied at write time
- [x] 2.6 Redact before storing — a message carrying a key or topic must not reach the row. Reuse the existing redaction rather than writing a second one
- [x] 2.7 Test: a run that never closes stays open, and the next `interruptStaleRuns` closes exactly it
- [x] 2.8 Test: closing twice does not produce two rows
- [x] 2.9 Test: an interrupted run reads differently from one completed with failures

## 3. The worker writes them

- [x] 3.1 `interruptStaleRuns` at startup, before `cron.schedule` and before any immediate run
- [x] 3.2 `openRun` before `runPipeline`, `closeRun` after — including when the pipeline itself threw
- [x] 3.3 Shutdown does **not** close the in-flight run as complete; the next startup settles it
- [x] 3.4 Report at startup how many stale runs were closed, if any — a nightly interruption is a signal
- [x] 3.5 Keep the split: decisions in `src/worker/runtime.ts`, wiring in `index.ts`
- [x] 3.6 `pnpm worker:once` and look at the row
- [x] 3.7 Kill `pnpm worker` mid-run, restart, confirm the row is closed as interrupted — **not done as stated**: a keyless run is over in milliseconds, so the open row was produced the way a kill leaves it (`openRun`, then process end) rather than by an actual mid-run kill. Row-equivalent, path not identical; recorded in the findings and only truly provable with a real key

## 4. The shell stops guessing

- [x] 4.1 View model for the worker status, server-side, reading only recorded rows
- [x] 4.2 Never derive anything from `WORKER_SCHEDULE` — no next-run time
- [x] 4.3 Three states at least: nothing recorded, last run completed, last run failed or interrupted
- [x] 4.4 `export const dynamic = "force-dynamic"` on the root layout; the shell now reads the database
- [x] 4.5 Wrap the read — an unreadable database renders an unknown state, not a broken 404 page
- [x] 4.6 Pass the status into `Sidebar` as a plain prop; it is a client component and imports no value from a view module
- [x] 4.7 Delete the hardcoded „Kein Worker läuft. Daten stammen aus dem Seed." and the stale comment above it
- [x] 4.8 Test the view model's branches, including the no-runs case

## 5. Seed and close out

- [x] 5.1 `src/db/seed.ts` writes one completed run with one failure, so both branches are on screen before a worker is ever started
- [x] 5.2 `pnpm verify`
- [x] 5.3 `pnpm build` — the layout change and the server/client boundary both surface here
- [x] 5.4 `pnpm db:seed`, then look at the shell on every screen
- [x] 5.5 Record in `docs/findings/`: the two-workers limit of `interruptStaleRuns`, and the one case where an interrupted row overstates the problem (pipeline finished, process died before the update)
- [x] 5.6 Update `CLAUDE.md`: runs are recorded, the record is written at the start and why, and that the shell claims nothing about a next run
- [x] 5.7 `openspec validate worker-lauf-protokoll --type change --strict`
