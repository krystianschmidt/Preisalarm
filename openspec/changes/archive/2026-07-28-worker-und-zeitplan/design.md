## Context

`runPipeline` processes every active product and nothing calls it. This change adds the caller.

The pipeline made a deliberate choice that this change either completes or undermines: it collects failures into a summary rather than throwing, reasoning that a background run has nobody watching and a thrown error is indistinguishable from a run with nothing to do. **That reasoning is only true if the summary is read.** A worker that ignores it makes the collection worse than throwing, because it looks intentional.

Two arrangements also become real here for the first time. Two processes sharing one SQLite file is what WAL and `busy_timeout` were configured for in the very first database change — and has so far only been tested with two connections inside one process. And nothing yet prevents a run from still being in progress when the next scheduled tick arrives.

## Goals / Non-Goals

**Goals:**

- A scheduler process separate from Next.js, as the concept requires.
- A single-run mode that is the main manual test path.
- The run summary printed, in a form a human reads at a glance.
- Overlapping runs prevented, and skipped ticks visible.
- Startup that refuses to pretend when configuration is missing.
- Predictable shutdown.

**Non-Goals:**

- Any change to what the pipeline does. The worker schedules and reports; it decides nothing.
- A second search-budget check. The pipeline enforces the ceiling; duplicating it here would be a second place the rule lives, and the two would drift.
- Retry policies. A failed run leaves everything eligible, so the next scheduled run is the retry.
- Structured log output, log files, log levels. One user, one terminal.
- Running the worker as a service or at boot. That is an operating-system concern and belongs in documentation, not in code.

## Decisions

### The scheduler is a thin shell around testable functions

`node-cron` calls a function; the interesting behaviour lives in functions that take no clock.

```
  cron.schedule(expr, tick)
        │
        ▼
     tick()  ── guard: already running? ──▶ report skip
        │ no
        ▼
   runPipeline()  ──▶  summary  ──▶  formatSummary()  ──▶  stdout
```

*Why:* testing a scheduler means either waiting for real time or faking timers, and faking timers mostly tests the fake. Overlap prevention, summary formatting and startup validation are ordinary functions with ordinary inputs — those get tested, and the cron wiring is left as the thin part it is. Stating that limit is more honest than a test that asserts `cron.schedule` was called with a string.

### Overlap is prevented by a guard, not a queue

A tick arriving during a run is dropped and reported, not queued.

*Why:* queuing a tick means the work eventually happens twice in quick succession, spending the budget twice for no new information — the price cannot have moved much in the minutes it took the first run to overrun. Skipping is also the more honest signal: repeated skips mean the schedule is too tight for the work, and a queue would hide that behind growing lag.

*Which invariant this protects:* the search budget. Two concurrent runs would each count their own searches against the ceiling, so the ceiling would bound neither.

*Cost:* a run that consistently overruns its interval executes less often than configured. Correct, and visible because the skips are reported.

### Startup validates and refuses; it does not soldier on

Missing search configuration or an unopenable database stops the worker from scheduling at all.

*Why:* the failure mode this avoids is the worst one available here. A worker that starts, schedules, and then fails every single night looks like it is working — the process is up, no error is on screen, and the user finds out weeks later that nothing was ever checked. Refusing to start is loud at exactly the moment somebody is watching.

*Alternative considered:* start anyway and let each run report its failures. Rejected — it is technically the same information, delivered at the one time nobody is looking.

### The summary is formatted for a human, not for a parser

A short block of lines, failures listed with product and query.

*Why:* the audience is one person in one terminal. Structured logging would be the right answer for something aggregated by a machine, and this is not that. The line to hold is that the summary must be *complete* — every failure, and the budget-exhausted state — not that it must be machine-readable.

*Which invariant this protects:* per-product isolation, which is only useful if the report says which products were isolated and why.

### The schedule comes from the environment, with the plan's default

`WORKER_SCHEDULE`, defaulting to `0 6 * * *`.

*Why:* frequency is the main lever on search-quota consumption, and the concept explicitly leaves the frequency question open. Making it a code constant would force a code change to answer a question the project has not answered yet.

*Cost:* a malformed expression is a runtime problem — hence the startup validation.

### Shutdown stops before the next product, not mid-product

An interrupt sets a flag; the run does not begin another product.

*Why:* interrupting mid-product would be fine for reads but can leave a product with price points written and its alert never evaluated — not corrupt, but inconsistent in a way that is invisible afterwards. Stopping at a product boundary keeps each product all-or-nothing without needing a transaction spanning the network calls.

*Honest limit:* the current run's in-flight product still finishes, so shutdown is not instant. Killing it harder is the user's option.

## Risks / Trade-offs

**Two processes on one SQLite file, now for real** → WAL and `busy_timeout` were configured for exactly this and tested only within one process. A long-running writer alongside the Next.js reader is the untested case. Mitigation: the settings are already correct in the shared connection module and `busy_timeout` makes a collision wait rather than fail; the honest position is that this change is the first real test of that, and it should be exercised deliberately with both processes running.

**The scheduler itself stays effectively untested** → Cron wiring is verified by running it, not by a test. Mitigation: keep the wiring trivial, put the logic in tested functions, and say so rather than adding fake-timer tests that mostly assert the fake.

**A worker that runs nightly and reports into a closed terminal** → The summary is only useful if someone sees it. If the process runs unattended for weeks, stdout is nobody. Mitigation: out of scope to solve, but named — persisting run summaries is a real follow-up, and it is the same gap that would let alert deduplication distinguish "offer vanished" from "no run happened".

**Interrupt during a product leaves that product half-processed** → Price points written, alerting not evaluated. Not corrupt: the next run re-evaluates alerting from stored history, so the effect is a delayed notification, not a lost one. Accepted and recorded.

**Startup validation could be too strict** → Refusing to start without a search key also blocks a user who just wants the worker running before configuring. Mitigation: report clearly and distinguish "cannot work at all" from "will fail until configured" — the database being unopenable is fatal, a missing search key is a loud warning at startup and a per-product failure at run time.

## Migration Plan

Additive: one module, two scripts, one dependency, one optional environment variable. Nothing existing changes, so nothing existing can break.

`WORKER_SCHEDULE` is optional and defaults to the plan's daily expression. Without `SERPAPI_KEY` the worker starts, warns, and every product fails at run time — which is itself worth seeing once.

Rollback is deleting the module and the scripts. The worker writes nothing of its own; everything it causes is written by the pipeline, and the existing delete path can undo that.

## Open Questions

- **Should run summaries be persisted?** Printing to stdout is useless for a process nobody is watching. A `runs` table would fix that and would also let alert deduplication tell "the offer vanished" from "no run happened" — the gap already recorded in the alerting design. One table would close both, which is an argument for doing it deliberately rather than incidentally.
- **What is the right default frequency?** `0 6 * * *` comes from the plan, but daily on a three-query specification is 90 searches a month against a ~100 allowance. The honest default might be weekly, or per-product frequency. The concept left this open and this change does not close it — it only makes it configurable.
- **Should the worker start with the app?** `concurrently` would make one command start both. Convenient, and it also makes it easy to forget the worker is running and spending quota.
