# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository status

**Mid-build — define → search → match → review → alert runs end to end on a schedule, and every step of it is now visible in the UI.**

Built: the SerpApi client ([src/lib/search/serpapi.ts](src/lib/search/serpapi.ts)), price-unit resolution ([src/lib/price/unit.ts](src/lib/price/unit.ts)), the Zod product spec ([src/lib/spec.ts](src/lib/spec.ts)), the SQLite/Drizzle layer ([src/db/](src/db/)), the deterministic filter ([src/lib/match/](src/lib/match/)), the alerting layer ([src/lib/alert/](src/lib/alert/), [src/lib/notify/](src/lib/notify/)), the pipeline that joins them ([src/lib/pipeline/run.ts](src/lib/pipeline/run.ts)), the **worker** ([src/worker/](src/worker/)), and a Next.js app with **Dashboard, Produkte, Produktdetail, Review, Alarme and Einstellungen** — reading *and* writing (pause/resume, delete, edit threshold, toggle alerting, answer review questions).

Products are created through the **AI definition chat** ([app/produkte/neu/](app/produkte/neu/)). A truly unused installation enters the three-step **onboarding** at [app/willkommen/](app/willkommen/) before the empty dashboard. Every sidebar entry now leads somewhere and all eight screens from the UI spec are built; onboarding deliberately has no entry because it is a first-run path rather than a main surface.

Two things are unverified rather than unbuilt: no real SerpApi response has ever been captured, and no real ntfy notification has ever been sent. Both are recorded in [docs/findings/](docs/findings/).

`pnpm db:seed` is the prerequisite for a useful `pnpm dev`; without it every screen shows its empty state.

The documents in `docs/` remain the specification and the source of truth for everything not yet built:

- [docs/preisalarm-tool-konzeption.md](docs/preisalarm-tool-konzeption.md) — *what* and *why*: problem framing, product spec model, architecture, tech-stack decisions, MVP scope. Deliberately contains no implementation steps.
- [docs/preisalarm-tool-implementierungsplan.md](docs/preisalarm-tool-implementierungsplan.md) — phased build plan (Phase 0–10) with target folder layout, DB schema, code sketches, npm scripts, and a "Definition of Done" per phase. **Start here when implementing.**
- [docs/projektbeschreibung-preisalarm-mockups.md](docs/projektbeschreibung-preisalarm-mockups.md) and [docs/design_handoff_preisalarm/](docs/design_handoff_preisalarm/) — full UI spec: all 8 screens, every state (loading/empty/error/variant), design tokens (colors, type scale, radii), and copy. `Preisalarm.dc.html` is a working HTML prototype; open it in a browser to see the intended UI. Its `support.js` is a proprietary prototype runtime — **reference only, do not port**.

When implementing a phase, follow the plan's folder structure rather than inventing a new one, so later phases line up.

## What the product is

A local, single-user price-watcher. The differentiator: a tracked "product" is not a fixed SKU but a **spec** — a category plus required attributes, brand allowlist, quantity, condition, and price threshold (e.g. "winter tyres 205/55 R16, Continental/Michelin/Goodyear, set of 4, ≤480 € per set"). An LLM slot-filling chat turns a vague user input into that spec; a background worker then searches, matches, records price history, and pushes alerts.

## Architecture (as designed)

Two processes, one SQLite file:

- **Next.js app (App Router)** — UI + API routes. Owns the AI definition chat and all CRUD.
- **Worker** (`src/worker/index.ts`, run via `tsx` locally, bundled to `dist/worker.mjs` in the image) — `node-cron` scheduler + the search/match pipeline. Deliberately separate from Next.js so it isn't tied to the request lifecycle, and it stays a separate process in the container stack too.

Pipeline per active spec: generate queries → SerpApi (Google Shopping) → **deterministic filter** (`accept` / `reject` / `uncertain`) → LLM verification only for `uncertain` → still unclear becomes a `review_item` the user answers in chat → write `price_point` → threshold check → ntfy push.

### Load-bearing invariants

- **Determinism first, LLM only on ambiguity.** The deterministic filter (`src/lib/match/filter.ts`) runs on every offer; the LLM is a fallback. This governs cost, latency and explainability — don't route everything through the model.
- **On doubt, ask — never decide silently.** Ambiguous matches go to the review queue. Ideally a user's answer amends the spec permanently (e.g. a new `mustInclude` token) so the same case is decided deterministically next time.
- **The spec is the single source of truth.** Search queries, matching, UI and alerts all derive from it. It is Zod-validated (`src/lib/spec.ts`) and stored serialized in `products.spec_json`; the same shape doubles as the LLM tool's JSON Schema.
- **SQLite needs WAL.** App and worker share one file — set `journal_mode = WAL` and `busy_timeout` at connection time or you get "database is locked".
- **No Edge runtime on DB routes.** `better-sqlite3` is a native module and must run in the Node runtime.
- **Per-spec / per-query isolation.** One failing product or query must not abort the rest of the run.
- **Price per unit vs. per set** is a real domain trap (tyres). `quantity` and `priceThreshold.scope` must be handled consistently in matching, alerting and every UI surface that shows a category price.
- **Alert dedup:** check the `alerts` table before sending, or a daily run spams the same offer.
- **Legal:** search goes through the SERP API only. No direct scraping of Idealo/Geizhals & co.

## Commands

These exist today:

```
pnpm verify         # THE command: format check, lint, typecheck, tests, audit
pnpm dev            # Next.js — run pnpm db:seed first or every screen is empty
pnpm worker         # node-cron scheduler, long-running, own terminal
pnpm worker:once    # one run, then exit — the main manual test path
pnpm build          # production build; server/client boundary errors surface here
pnpm test           # vitest run — never makes live network calls
pnpm test:watch     # vitest watch
pnpm typecheck      # tsc --noEmit
pnpm db:generate    # drizzle-kit generate (after editing src/db/schema.ts)
pnpm db:migrate     # apply migrations
pnpm db:studio      # drizzle-kit studio
pnpm db:seed        # dev seed data — wipes the tables first, safe to re-run
pnpm lint           # eslint
pnpm format         # prettier --write
pnpm review:check   # answered questions stay answered — until a spec edit; MODIFIES THE SEED, re-run db:seed after
pnpm build:worker   # bundle the worker to dist/ (container image; no tsx at runtime)
pnpm build:migrate  # bundle the migration entry to dist/
pnpm capture:serp "<query>" <file.json>   # SPENDS SERPAPI QUOTA
pnpm exec tsx scripts/lock-probe.ts       # re-measures the worker lock on this platform
```

Run `pnpm verify` before calling anything done. It is the single answer to "is this tree sound".

### What lint does and does not enforce

ESLint covers unused variables and imports, floating and misused promises, and consistent type-only imports. Two documented conventions are **deliberately not** lint rules, because a rule that half-works gets disabled and then enforces nothing:

- **No literal hex colour in a component.** A rule would fire on `app/globals.css` and the chart series, where hex values are correct. Still a convention; still a review finding.
- **No raw stored minor-unit integer in a template.** This is a type problem, and the branded `MinorUnits` type already prevents it more reliably than a linter could.

The **server/client boundary** is not lint-enforced either — `next/core-web-vitals` has no rule for it, and `server-only` cannot be added to `src/db/` because Vitest does not set the `react-server` condition and every database test would fail on import. It is caught by `pnpm build`, which is part of `pnpm verify`'s sibling checks and has caught it before.

**The ESLint plugins are wired directly, not through `eslint-config-next`.** That package is still eslintrc-shaped, so using it from a flat config needs `FlatCompat` — which throws "Converting circular structure to JSON" as soon as the plugins it pulls in ship a flat config of their own. `@eslint/eslintrc` 3.3.6 is the newest release and does not fix it, so the shim is the problem, not the version. [eslint.config.mjs](eslint.config.mjs) imports `@next/eslint-plugin-next`, `eslint-plugin-react`, `eslint-plugin-react-hooks` and `eslint-plugin-jsx-a11y` itself. Note the config *keys* differ per plugin and per major — the Next plugin moved its flat config from `flatConfig.coreWebVitals` (v15) to `configs["core-web-vitals"]` (v16), and react-hooks keeps its flat variants under `configs.flat`.

This wiring is stricter than what came before: it found a `Date.now()` read during render and four accessibility defects that the previous setup never reported.

Run a single test file with `pnpm vitest run tests/price/unit.test.ts`, or a single case with `-t "<name>"`.

**Runtime: Node 24.18.0 (Active LTS), pnpm 11.17.0.** The version pins this project used to carry — pnpm 9.15.9, `better-sqlite3` `^11`, Next 15 — all existed for one reason: the machine ran Node 20, which is now end-of-life. They are gone. `pnpm` comes from Corepack, and its shims live **per Node version**: after any `nvm use`, run `corepack enable pnpm` again or `pnpm` is simply missing.

**Two pnpm 11 behaviours worth knowing before they bite:**

- **`pnpm.overrides` and `pnpm.auditConfig` in `package.json` are no longer read.** pnpm warns once and carries on, so security overrides left there stop applying without anything failing. They live in [pnpm-workspace.yaml](pnpm-workspace.yaml) now — that file is settings, not a workspace definition.
- **Build scripts do not run unless allow-listed** (`allowBuilds`). `better-sqlite3` is native and needs it. A package added later that silently does nothing may simply never have run its install script.

`nvm` itself cannot be driven from a non-interactive shell: `nvm.exe` detects it and opens a "Terminal Only" dialog instead of answering. Node version changes belong in a real terminal, elevated.

**After any Node version change, two things go missing** — nvm-windows keeps both per version, not in one shared place:

- Corepack's shims. `corepack enable pnpm`, or `pnpm` is simply not found.
- **Every globally installed CLI**, including `openspec` (`npm i -g @fission-ai/openspec`). This is not hypothetical: deleting the old Node version took the OpenSpec CLI with it, and `npx openspec` then failed with "could not determine executable to run".

### Running it locally: two terminals

`pnpm dev` and `pnpm worker` against the same SQLite file. This is what WAL and
`busy_timeout` were configured for, and it is verified — see
[docs/findings/worker-betrieb.md](docs/findings/worker-betrieb.md).

The worker is its own process on purpose. A job tied to a Next.js request
lifecycle stops exactly when a background watcher should be working.

- **Read the summary.** `runPipeline` collects failures instead of throwing,
  because a scheduled run has nobody watching. That trade is only sound because
  the worker prints every failure with its product and query. A worker whose
  output nobody reads makes collecting failures *worse* than throwing.
- **The schedule is the quota lever.** `WORKER_SCHEDULE`, default `0 6 * * *`.
  One daily three-query spec is ~90 searches a month against a ~100 allowance.
- **Overlap is skipped, not queued.** A tick during a running job is dropped and
  said out loud. Queuing would spend the budget twice for a price that cannot
  have moved, and repeated skips are the signal that the schedule is too tight.
- **Startup is loud about missing configuration** but only fatal when nothing
  can work at all (no database). A missing `SERPAPI_KEY` warns and runs — the
  failure mode to avoid is a worker that looks healthy while failing nightly.
- **Shutdown is not instant:** the in-flight product finishes, so its price
  points are not written with alerting never evaluated.
- **The schedule's time zone is stated, never inherited.** `WORKER_TZ` (then
  `TZ`, then `Europe/Berlin`) is passed to `cron.schedule` explicitly and named
  in the startup output next to the expression. A cron expression is a claim
  about a local hour, and a container's clock is UTC unless told otherwise — an
  unstated zone runs the job at an hour nobody chose, with nothing failing. An
  unknown zone name is **fatal**, like an invalid cron expression: substituting
  the default would report success while running at the wrong time.
- Decisions live in `src/worker/runtime.ts` as plain functions and are tested
  there. `src/worker/index.ts` is cron wiring, verified by running it. No
  fake-timer tests — they would mostly assert the fake.

### One worker per database, decided by the OS

`src/worker/ownership.ts`. The worker holds an unfinished `BEGIN EXCLUSIVE` on a
dedicated SQLite file (`worker.lock`, beside the database). A contender gets
`SQLITE_BUSY` immediately; when the owner ends — cleanly, by `SIGKILL`, by power
loss — the kernel drops the lock.

- **Never decide liveness from a stored PID.** That is what this replaced. A PID
  is unique only inside its namespace, so a worker restarted in a container is
  PID 1 again, reads its own predecessor's abandoned claim as "that process
  exists", and refuses to start *forever* — repairable only by hand-editing a
  database row. The regression test plants a claim carrying the current
  process's own PID and requires startup to succeed.
- **The `worker_ownership` row reports, it does not decide.** It names the owner
  in the German conflict message. A held lock with no row still refuses the
  contender, and says so without hedging.
- **No WAL on the lock file** — but not because WAL fails to lock. It excludes a
  second writer just as well; that was measured. Without WAL there are simply no
  `-wal`/`-shm` companions to recover after a hard kill, which is a
  simplification exactly where recovery-after-hard-kill is the point.
- **`busy_timeout = 0` is set before the journal mode.** Setting the journal
  mode is itself a write: with better-sqlite3's default five-second busy handler
  still in place, a contender waits five seconds and then reports a generic
  error instead of "busy". Found by a test that was suspiciously slow.
- **Fail closed only when the lock cannot be evaluated at all** — there is no
  longer an "ambiguous liveness" state to guess about. That case gets its own
  message; reporting it as "another worker is running" would send the reader
  hunting for a process that does not exist.
- **Anything holding the lock must release it on every escape path**, including
  a throw while building the claim. Verified by `scripts/lock-probe.ts` on
  Windows; see [docs/findings/worker-sperre.md](docs/findings/worker-sperre.md).
  **The Linux/container half is unmeasured.**

### Runs are recorded

`runs` and `run_failures` ([src/db/runs.ts](src/db/runs.ts)) exist so the run
summary outlives the terminal. Printing it was the only thing that justified
`runPipeline` collecting failures instead of throwing, and a worker under a
service manager prints into a log nobody opens.

- **The row is written when the run *starts*.** A row written only on success is
  missing in exactly the case worth seeing, and an absent row is
  indistinguishable from "the worker never started" — the confusion this table
  exists to end. `openRun` before `runPipeline`, `closeRun` after.
- **Anything still open at startup is closed as `interrupted`**, before
  scheduling. Not decided from age: a staleness threshold is wrong for every
  schedule but the one it was picked for. Shutdown deliberately leaves an
  in-flight run open — completing it there would record work that was not done.
- **`closeRun` only closes a run that is still open.** A straggler must not
  overwrite an outcome a later startup already settled.
- **Failures get one row each**, with the product *title copied*, so a failure
  outlives the product it names and "which product fails every night" is
  answerable without parsing prose.
- **Messages are redacted before storage** — a stored message is displayed and
  kept indefinitely, which is worse than a log line.
- **The shell says nothing about a next run.** The schedule describes a
  *running* worker, and nothing the app reads establishes that one exists. The
  string this replaced — „Kein Worker läuft" — was the same fabrication
  inverted, and was displayed while the worker was running.
- **The root layout is `force-dynamic`** because the shell reads the database.
  Before this, `/_not-found` prerendered and the read would have run at build
  time. No route is static any more.

See [docs/findings/worker-lauf-protokoll.md](docs/findings/worker-lauf-protokoll.md) for what is verified and what is not — notably that the interrupted branch was reproduced from an equivalent open row rather than an actual mid-run kill.

### Each product's own outcome is recorded too

`run_product_outcomes` and `run_product_rejections` hold what one run did with one product. `run_failures` could never answer "which product is searched and never matches anything", because that product does not fail: its searches succeed, its offers come back, the filter turns every one away, and it writes nothing and throws nothing. The run reports a clean result while the product spends quota indefinitely.

- **A missing row is not a zero.** A row exists only for a product a run *reached*. The budget ran out, the run predates the tables, the product is newer than the last run — all three mean "not searched", and a row of zeros would say "searched and found nothing" instead. Every denominator is therefore **runs holding a record for this product**, never the number of runs.
- **A separate table, not a discriminator on `run_failures`.** A row there means "something went wrong", and `/laeufe` counts rows directly. A second meaning behind a nullable column would change what that screen reports without touching it.
- **The tally stores the specification's side only** — the missing token, the attribute key, the required condition, which side of the price band. Never the observed price, merchant or title. `rejectionKey` in [src/lib/match/rejectionTally.ts](src/lib/match/rejectionTally.ts) is exhaustive over `RejectReason`, so this is a signature rather than a convention: a caller holding an offer has nothing to pass. Keyed by the specification the table is bounded by the product's rules; keyed by the offer it would grow with the market and quietly become an offer archive.
- **A filter rejection and a user's own rejection are counted apart.** Merging them would make a product where six offers were rejected by hand read like one that matches nothing, and the edit it suggests would be wrong.
- **Unlike a failure, an outcome does not outlive its product** — real foreign key, cascade, no copied title. A failure is read on a screen about runs where the product is often deleted *because* it failed; an outcome is read only in its product's own context.
- **`closeRun` skips a product deleted since the run** rather than letting the foreign key abort the transaction and take the run record with it. App and worker run concurrently, so this is reachable.
- **The tally is "what was noticed first".** `classifyOffer` chains its checks with `??`, so an offer failing three rules counts only on the foremost. Loosening one rule can therefore make the numbers behind it *rise*.

### Where the absence is read

[src/lib/view/absence.ts](src/lib/view/absence.ts) turns the records into one discriminated `MeasurementAbsence`: `never-searched` · `no-offers` · `all-rejected` · `awaiting-review`. „Noch nicht gemessen" used to be one string for all four.

- **`awaiting-review` is checked first and carries no basis.** An open question can only exist because a run saw the offer, so it outranks an empty outcome table — otherwise a product whose questions predate these tables reads "noch nicht gesucht" while the question from that search waits in the queue.
- **No cause is named.** A specification that matches nothing and a product nobody is selling produce identical records. The panel reports counts and offers the editor; it never says what is wrong.
- **A read failure is never an absence.** Both screens wrap the whole load, and a test drops the table to insist `loadProductSummaries` throws rather than returning products that look unsearched.

See [docs/findings/stilles-nichtfinden.md](docs/findings/stilles-nichtfinden.md) — notably that the distribution of rejection reasons has never been seen against real merchant titles, and that no real worker run has ever written one of these rows.

### Where the runs are read

[app/laeufe/](app/laeufe/) shows the recorded runs. Reached from the sidebar's status block, which is the only place already saying a run happened; **no navigation entry** — you arrive because something looked wrong, not because you set out to read runs.

- **Recurrence is the point, not the list.** `run_failures` is one row per failure so „which product fails every night" is answerable; a reverse-chronological list of runs answers „what happened last night" and leaves that shape unused. The screen leads with a per-product tally.
- **Two numbers, two questions.** „2 von 4 Läufen" and „6 Fehler" differ when a product has three search queries and all of them fail. Neither alone says it.
- **No rate, no trend, no claim about now.** The records begin at an arbitrary date, so every count carries how many runs it was drawn from and since when. A product that failed on every recorded run is not thereby failing *now* — the screen says so.
- **An interrupted run shows the reason its counts are missing, never zeros.**
- **Failures group by product id and display the newest recorded title.** Titles are editable, so grouping by name would split a product's history at the moment somebody renamed it. A deleted product is named and not linked.
- The sidebar link is absent when nothing is recorded — linking from „noch kein Lauf" to an empty screen is an offer with nothing behind it.

See [docs/findings/lauf-historie-screen.md](docs/findings/lauf-historie-screen.md).

## Settings screen

[app/einstellungen/](app/einstellungen/) says which credentials are set, what the operating values are, and what the recorded runs have spent. Read-only.

- **No credential value reaches the screen — no mask, no tail, no length, no hash.** Stricter than the usual convention, for a reason specific to this project: the ntfy topic *is* ntfy's only access control, and unlike a log line a rendered page hands it to whoever is looking. Verified by planting values and grepping the **delivered response**, not just `.next/static` — a server component's view model travels in the RSC payload, so a bundle grep alone would miss it.
- **"Hinterlegt" is presence, never validity.** An expired key is set. Whether it works is answered by the next run, and the screen says so and points at the sidebar.
- **One judgement of "configured"** — `isConfigured` in [src/lib/config.ts](src/lib/config.ts), shared with `describeStartup`. Whitespace counts as absent. Two implementations would drift exactly there, and the drift reads as a screen saying all is well while the worker says nothing works.
- **Search consumption is a floor and says so.** `capture:serp`, pre-table runs and interrupted runs are all missing from it. **No remaining balance, no bar** — that would fold an unverified allowance, an unknown reset date and an incomplete counter into one confident number, and a total that under-reports reads as headroom.
- **An interrupted run contributes nothing, not zero.** It spent searches nobody counted.
- **No "test connection" action.** It would spend a search from the allowance the same screen reports on.
- **The screen reports the app process's environment**, not that of a separately started worker. The run record is the cross-check.

See [docs/findings/einstellungen-screen.md](docs/findings/einstellungen-screen.md).

## Shipping it: the container stack

`Dockerfile`, `docker-compose.yml`, `docker-entrypoint.sh`. One image serving
three roles by command — migration, app, worker — so app and worker can never be
at different versions against one database. Development stays outside the
container; `pnpm dev` and `pnpm worker` are unchanged.

- **The app and the worker stay separate processes.** Packaging must not quietly
  merge them: that would reintroduce exactly the request-lifecycle coupling the
  architecture rejects, and merge two logs read for different reasons.
- **Migration is its own one-shot service**, ordered by
  `service_completed_successfully`. Two entrypoints migrating concurrently would
  be a bet on Drizzle's migration table under concurrency that nobody makes.
- **Named volume, never a bind mount.** WAL's locking needs a filesystem that
  honours locks; the Windows filesystem bridge does not reliably, and the
  failure looks like intermittent "database is locked" rather than a
  configuration error. The lock file lives in the same volume for the same
  reason — a lock on a different filesystem excludes nobody.
- **Configuration is `${VAR}` under `environment:`, never `env_file:`.** A stack
  created in Portainer's web editor has no file beside it.
- **`APP_ORIGINS` is not optional behind a proxy.** The whole write path is
  server actions, and Next rejects one whose origin does not match the host. The
  symptom is the worst available: every screen loads, nothing saves, nothing
  names the cause. `proxy.ts` writes that missing line — **it explains, it does
  not enforce.** Next already performs the check; a second gate would be a
  second place to keep right.
- **Next 16 renamed `middleware.ts` to `proxy.ts`** (function `proxy`). The old
  name still builds, with a deprecation warning.
- **The health check must not touch the database.** It would turn a moment of
  lock contention into a container restart, and a restart is the last thing a
  lock problem needs.
- **Nothing runs as root.** A fresh named volume inherits the ownership of
  `/app/data` from the image, which is what makes it writable without a root
  fix-up. The entrypoint checks writability and fails with its own message
  rather than letting SQLite report it as a database problem.
- **The image carries no secret and no database.** `.dockerignore` covers `.env`,
  `data/`, `*.db*` and `worker.lock`; a published layer cannot be recalled.
- **The compose pins a version tag, not `latest`.** A redeploy must not hand the
  recipient a version they did not ask for.
- **The application has no authentication, and the delivery says so** — in the
  README and in the compose header. Do not add wording that implies protection
  that does not exist.
- **The standalone output does not put `better-sqlite3` where ordinary module
  resolution finds it** — only inside pnpm's `.pnpm` layout, which Next's own
  traced requires resolve and `require("better-sqlite3")` from the bundled
  worker does not. The Dockerfile lifts the resolved package to
  `/app/node_modules/better-sqlite3`. Caught by reading `.next/standalone`, not
  by running anything; the symptom would have been a silent worker beside a
  working app.
- **Almost none of this has been run.** No image built, no container started.
  [docs/container-testlauf.md](docs/container-testlauf.md) is the runbook that
  settles it, step by step with the expected output;
  [docs/findings/container-auslieferung.md](docs/findings/container-auslieferung.md)
  holds the line between measured and merely written.

## Conventions

- **UI copy is German.** Keep it German. Code identifiers, comments and these docs' technical parts stay in the usual English/German mix already present.
- Secrets live in `.env` (never committed): `SERPAPI_KEY`, `ANTHROPIC_API_KEY`, `NTFY_TOPIC`/`NTFY_SERVER`, `DATABASE_URL`, and the `SEARCH_GL`/`SEARCH_HL`/`SEARCH_GOOGLE_DOMAIN` region settings. Keep `.env.example` in sync.
- The SQLite file lives in `data/` and is gitignored.

## Testing approach

The suite must never make a live provider call: [tests/setup/no-network.ts](tests/setup/no-network.ts) replaces the global `fetch` with one that throws, so an accidental live call in a watch loop can't burn the ~100-searches/month quota. Code that needs a request takes an injected `fetch`.

Real SerpApi responses go in `fixtures/*.json` untouched. Hand-written test data lives separately in `fixtures/titles/` and is marked synthetic — don't mix the two. Table-driven cases are the norm.

## Caveats when following the docs

Claims below are marked **[assumed]** where nothing has verified them against reality, and **[verified]** where something has. Do not upgrade an assumption to a fact without evidence.

- **[assumed] SerpApi response field names are still unverified.** [src/lib/search/serpapi.ts](src/lib/search/serpapi.ts) encodes the plan's assumed mapping as a hypothesis, and boundary validation makes a wrong guess fail loudly rather than silently return zero offers. [docs/findings/serpapi-response.md](docs/findings/serpapi-response.md) tracks what still needs checking against a real capture.
- **[assumed] The filter's price-plausibility band** (`MIN_PLAUSIBLE_FACTOR` 0.15, `MAX_PLAUSIBLE_FACTOR` 5) is guessed. There was no data to calibrate against. Revisit after the first real capture.
- **[verified] Cascading deletes work.** Declared two changes before anything exercised them; now covered by a test that deletes a product with all four dependent record types.
- **[verified] Dependency tree is clean** — `pnpm audit` reports no known vulnerabilities. The one advisory that was previously *accepted* rather than fixed is now fixed; see [docs/security-advisories.md](docs/security-advisories.md).
- **Test coverage is measured, and the figure lives in exactly one place** — [docs/findings/test-coverage.md](docs/findings/test-coverage.md), with the date it was measured and the command that produced it. **No number here on purpose.** This line used to carry one; it disagreed with the finding by six points and both disagreed with reality, because a bare percentage decays without anything failing. Run `pnpm coverage` to get today's. Thin spots are named there rather than averaged away, and a module is excluded from the measurement only where something else verifies it — that something else being named next to the exclusion.
- **Matching is deterministic** ([src/lib/match/filter.ts](src/lib/match/filter.ts)). `classifyOffer` is pure and returns `accept` / `reject` / `uncertain`. **`uncertain` is an escalation path, not a polite reject** — consumers must route it to the review queue, never drop it. Reasons are structured (which rule, what it wanted) so the same value can serve a log line, a German review question via `describeClassification`, and a future rule-learning step. It is **unverified against real merchant titles**; the corpus in `fixtures/offers/` is hand-written.
- **`requiredAttributes` is enforced** by per-key matchers in [src/lib/match/attributes.ts](src/lib/match/attributes.ts) — `size`, `season`, `condition`, `load_index`. An attribute value is **not** a substring of the title: `season: "winter"` matches `Winterreifen`, `M+S` and `Alpin`. Matchers return three outcomes; `not-stated` must never be treated as a contradiction.
- **An attribute key with no matcher escalates the offer** to `uncertain` rather than being skipped. If the definition chat later invents keys freely, the review queue fills with questions nobody can answer — the matcher table has to keep up with what the chat produces.
- **Per-unit vs. per-set is resolved** by [src/lib/price/unit.ts](src/lib/price/unit.ts). Consumers compare `comparisonValue()`, never a raw offer price, and must handle the `unknown` verdict as an escalation — the type system enforces that the unresolved branch carries no price.
- **Money is stored as integer minor units**, not `real` as the plan's schema sketch shows. Convert at the boundary via [src/lib/price/money.ts](src/lib/price/money.ts); per-unit values are derived floats and are never persisted.
- **The LLM tool schema is derived** from the Zod spec ([src/lib/llm/toolSchema.ts](src/lib/llm/toolSchema.ts)), not hand-written as in the plan's Phase 5. Adding a spec field must not require a second edit.
- **`better-sqlite3` is native** — any Next.js route touching the database must run in the Node runtime, never Edge. It also cannot be imported from client components.

## UI conventions

- **Server components read the database; client components receive plain props.** A client component may import a *type* from a view module (erased by `verbatimModuleSyntax`) but never a value. A violation usually surfaces at `pnpm build`, not in dev.
- Every DB-reading route declares `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"` — the latter keeps data out of the build output.
- **View models are built server-side** in [src/lib/view/](src/lib/view/). Components render prepared data; they do not compute deltas, pick a comparison basis, or convert money. That is what keeps two screens from disagreeing about what a product costs.
- **A failed read is never empty domain data.** Use the discriminated result from [src/lib/view/load.ts](src/lib/view/load.ts): `ready` may carry a real empty collection, while `error` carries no data at all. On failure the page keeps its frame and inline error, but shows no derived zero, empty-state claim, empty-state action or collection control. „0 offen“ and „Alles geprüft“ are facts only after the query succeeded.
- **A price is never rendered without its unit** for a multi-quantity product. `PriceView` binds amount and label together so a call site cannot pass one and forget the other — but the binding only holds if the value is *rendered*, not unwrapped. Reading `view.formatted` in a component defeats it, and that is how a price target came to sit bare beside a labelled current price: `Price` renders one shape (right-aligned, stacked, bold), so every call site that needed another took the escape hatch. `PriceInline` is the other shape. **The check is one command:**

  ```
  grep -rn "\.formatted" app/ src/components/
  ```

  Outside `src/components/ui/primitives.tsx` and the `Delta` view, the result must be empty. Deliberately not a lint rule — the project's position on half-working rules stands, and this grep has no false-positive shape. For a string context with no component to render into (a chart annotation), `formatPriceWithUnit` produces the pair; concatenating by hand is what eventually drops the label.
- **A view model must not flatten a price into a string.** `KeyFigure` on the detail screen is discriminated (`kind: "price" | "text"`) for that reason: it used to be `{ value: string }` for everything, so the unit was gone one layer *before* any component could have rendered it, and the grep above could not see it. A merchant count and a percentage are text; money is a `PriceView`.
- An offer whose unit resolution is `unknown` renders as needing review — never with a price, delta, or target-reached state.
- Design tokens live in the `@theme` block of [app/globals.css](app/globals.css). A literal hex value in a component is a defect.
- **Do not fabricate system state.** The prototype shows "Zuletzt 14:32 · Nächste 18:00"; there is no worker, so the shell says the search is inactive. The same rule governs controls: a control is either absent or it works. Nothing renders as editable-but-inert.

## Onboarding

- **First use is a successful read, not the absence of one.** `/` redirects to `/willkommen` only after the dashboard established that there are no products and the completion cookie is absent. An unreadable database keeps the real dashboard error; it is never relabelled as a new installation.
- **Completion follows a consequence.** A long-lived HTTP-only SameSite cookie is written only when onboarding is skipped or a product write succeeds. Merely reaching step 3, failing validation or abandoning the definition chat completes nothing. Any successful product creation writes the marker, so deleting the last product later does not turn ordinary emptiness back into first use.
- **Credential status has one safe projection.** `buildCredentialStatuses(env)` feeds both Settings and onboarding and returns only label, variable name, presence, consequence and maintenance location. No value, mask, tail, length or fingerprint may enter browser props. Presence is never validity; status refresh makes no provider request.
- **The onboarding example is prepared, never sent.** `/produkte/neu?start=winterreifen` maps one allowlisted token to an editable initial draft. Navigation does not call Anthropic; only the existing submit action may do that. Unknown and repeated tokens resolve to an empty draft.
- Onboarding has no sidebar entry and no special layout. It stays inside the persistent shell and remains directly reachable for inspection; after skip/completion the ordinary dashboard empty state is the return path.

## Pipeline

- **`src/lib/pipeline/run.ts` is the only component that spends SerpApi quota.** The search function is injected, so tests cannot spend any.
- **The unit is resolved once per offer** and that same resolution feeds both `classifyOffer` and the stored `bundle_count`. Resolving twice would let the judged value and the stored value diverge after a rule change.
- **`uncertain` becomes a review item and no price point.** An uncertain price is not comparable; storing it would put an uninterpretable number where the chart, the KPI row and the alert all read.
- **One measurement per offer per run.** A specification carries several queries and a well-ranked offer comes back from more than one, so `handleOffer` consults a run-scoped set before writing. Deliberately *not* a unique index: the rule is "once per run", and the database has no concept of a run — an index over `(product_id, url, timestamp)` would only work because `now` happens to be shared across a product's writes, which is a property of the caller. Across runs, appending stays exactly right. The key is the URL, falling back to `merchant|rawTitle`; that fallback is run-scoped only and must never be reused as a persistent identity.
- **Summary counts describe rows written, not offers processed.** `matchesRecorded` used to count every occurrence and report three for the one row `upsertMatch` wrote. The run summary is the only evidence a scheduled run leaves — the same argument that justifies collecting failures instead of throwing.
- **The search budget is enforced across the run, not per product.** Twelve products at three queries each is a third of the monthly allowance while every product behaves correctly. `MAX_SEARCHES_PER_RUN` is a safety net against loop bugs, not a frequency policy.
- **Failures are collected, never thrown.** One query failing leaves the product's other queries running; one product failing leaves the run's other products running. The run summary is the only evidence a background run leaves — read it.
- Review items are deduplicated by offer URL, inheriting the same stability question as `matches`.

## Review queue

The pipeline asks; [app/review/](app/review/) is where the asking is answered. Before this existed the dashboard said "Prüfung nötig" and linked to a screen that could not resolve anything.

- **An answer is final, and that is enforced by `matches`.** Confirming writes `decision: "accepted"`, rejecting writes `"rejected"`, and `handleOffer` consults that row **before** classifying. Deduplicating against open review items only — which is all the pipeline did — stops working the moment answering is possible: an answered item leaves no open row, so the next run asks again. The queue then refills faster the more diligently it is worked through.
- **Confirming records the price point the pipeline withheld.** An uncertain offer writes none, so an answer that only flipped a flag would discard the measurement the user just validated.
- **A confirmed offer keeps being measured.** Suppressing the question but dropping the offer would fix the queue by opening a gap in the price history.
- **Answering sends no alert.** The user is looking at the price, a delivered push cannot be withdrawn, and a second entry into alerting would be a second place the dedup rule must be right. The next scheduled run evaluates it.
- **Undo reverses everything**, in one transaction: price point, match decision, and any learned rule. A partial reversal would leave the filter deciding on grounds the user withdrew — invisible, because a learned rule shows up only as offers that stop appearing. Reversal stays available in the answered list, not just the toast: a rejected offer appears on **no other screen**, because the detail screen's offer table is built from price points and a rejected offer has none.
- **`not-discriminating` is not answerable per offer.** The specification is too vague, so every offer raises it. Those collapse into one entry per product whose only action is editing the product — and that action now links to `/produkte/<id>?bearbeiten=1`, which opens the editor. It used to land on a screen where only the price target could change, so the entry could never be settled.
- **The reason is stored structurally** (`reason_rule` / `reason_detail`), not just as German prose. Prose cannot be grouped or compared — and parsing it back is the defect shape the audit already found once.
- **A user-supplied bundle count lives on the match**, never derived from a price point. A measurement must not double as configuration.
- `review_items.price_point_id` has **no `onDelete` clause on purpose** — SQLite cannot add one via `ALTER TABLE`, so declaring it would describe a constraint the migration does not create. Anything deleting a referenced price point must clear the column first.

## Definition chat

Two tools, and the model is *forced* to use one (`tool_choice: {type: "any"}`): it either asks one question or delivers a complete specification. Letting it reply in prose would turn "asking" versus "done" back into a guess about text.

- **The guard is the point, not the chat.** [src/lib/llm/guard.ts](src/lib/llm/guard.ts) runs `parseSpec` — the validator the *worker* reads through — on whatever the model produced. Two validators over one shape means anything passing the JSON Schema and failing Zod would be stored and then unreadable.
- **A required attribute key with no matcher is rejected, and the key is named.** This is the sharpest failure the chat can cause: such a key escalates *every* offer for that product to `uncertain` forever, and no answer in the review queue helps. The prompt is generated from `MATCHED_ATTRIBUTE_KEYS`, and the guard enforces it — belt and braces, because a prompt is advisory.
- **Search queries are capped at 5 and rejected, never truncated.** Silently dropping part of what the model produced leaves a specification the user never agreed to. Not a budget policy — `WORKER_SCHEDULE` is that lever.
- **Nothing is repaired.** A filled-in default is a product the user never agreed to.
- **`claude-opus-5` by default**, overridable with `ANTHROPIC_MODEL`. Do not downgrade for cost in code — a specification is written once and runs unattended for months. `max_tokens` is generous because thinking is on by default and the cap covers thinking *plus* answer.
- **`stop_reason: "refusal"` is checked before `content` is read.** A declined request returns HTTP 200 with empty content, which would otherwise read as "the model called no tool".
- The client is injected, like `search` and `fetch` elsewhere — the suite makes no live call. The SDK and key are server-only; verified against the built client bundle, see [docs/findings/ki-definitionschat.md](docs/findings/ki-definitionschat.md).
- **[assumed] The derived tool schema has never been sent to the API.** It is unit-tested and unproven. Same status as the SerpApi field names.

## Alerting

- **The dedup rule is derived, not stored.** `decideAlert` walks price history back to the first point *above* the threshold; if any point in that below-target run was already alerted, it stays silent. No flag — a flag needs something to reset it, and that becomes a second place the rule lives.
- **The reset condition is the price rising above the target**, not a time window. That is exactly what the detail screen promises ("nur einmal alarmieren, bis der Preis wieder steigt").
- **Record only after delivery succeeds.** The record is what causes future silence, so writing it before a failed send would silence a product that was never notified. The opposite risk — a crash between send and record — costs one duplicate, which is recoverable.
- **Pausing beats everything**, including `alerts_enabled`. It is the only complete brake the system has.
- **The ntfy topic is a secret.** ntfy has no authentication by default, so the topic is the access control. Same treatment as the SerpApi key: `.env` only, redacted from every error and log line.
- **[assumed] The delivery path is unverified.** The suite blocks the network, so only `pnpm alert:test` proves ntfy still accepts the request shape — see [docs/findings/ntfy-zustellung.md](docs/findings/ntfy-zustellung.md).

## Alert history

[app/alarme/](app/alarme/) shows what was announced. It is the only screen whose content is entirely past, which is where all of its rules come from.

- **An entry reads nothing from the current specification except the title.** Everything else comes from the `alerts` row or the price point it references — both immutable.
- **The alert stores the whole comparison**, not just the threshold: `threshold_amount`, `threshold_scope`, `comparison_value` and `quantity`. Two of those are not obvious. `comparison_value` cannot be rebuilt from the price point, because turning a listed price into a comparable one needs the offer's bundle count *and* `spec.quantity`. `quantity` decides what the amounts *mean* — «480 €» for a set of four relabelled «pro Stück» is wrong by a factor of four. Storing only the threshold saves the numbers and borrows their labels from configuration that has since moved.
- **All four or none.** A partial record renders as "Preisziel von damals nicht aufgezeichnet" and shows only the merchant's listing. Completing it from today's product is exactly the falsehood the screen exists to avoid. Old rows — including the seed's alert — genuinely have none, and are **never** backfilled.
- **No delivery claim.** The row exists because ntfy accepted the request; nothing here has ever confirmed a push arrived. The channel is named, and there is no `delivered` field to be misread as confirmation.
- **No statement about the offer now.** That would need a fresh search, spending metered quota from a screen opened to read.
- **The dashboard does not link "Zuletzt erreichte Ziele" here.** A reached target and a sent alert are different facts — pausing, `alerts_enabled` and the dedup rule each break the correspondence on their own.

The full branch — amount, target, delta, unit — is covered by tests but has not yet been seen with real data, because that needs a run that actually alerts. See [docs/findings/alarme-screen.md](docs/findings/alarme-screen.md).

## Write path

- Mutations are **Server Actions** in [app/produkte/actions.ts](app/produkte/actions.ts), calling [src/db/mutations.ts](src/db/mutations.ts). They **return** an error result rather than throwing — a Server Action that throws surfaces as a silent no-op.
- **Threshold edits are transactional.** The threshold lives in `spec_json` *and* in the lifted `threshold_amount` / `threshold_scope` columns; writing them separately leaves a window where the worker and the UI read different targets. `updateThreshold` writes all three in one transaction.
- **Amend, never reconstruct.** Use `amendThreshold(spec, next)` from [src/lib/spec.ts](src/lib/spec.ts). Building a spec from form fields silently drops `searchQueries`, `matchRules` and the attribute maps — and still validates, because they all have defaults.
- **`alerts_enabled` is separate from `status`.** `status` answers "should the worker check this", `alerts_enabled` answers "should it notify me". Suppression is asymmetric: a paused product never alerts regardless of the flag; alerting off still tracks.
- **Confirmation matches consequence.** Deletion is irreversible (price history cannot be re-measured) and is confirmed; pausing is reversible and gets an undo toast instead. Do not add confirmations to reversible actions — it trains people to dismiss dialogs.
- **The specification itself is editable** ([src/components/detail/SpecEditor.tsx](src/components/detail/SpecEditor.tsx) → `saveSpecAction` → `updateSpec`). `type` is shown as fixed and never offered: it selects which other fields mean anything, so changing it would make the price history the answer to a different question. `amendSpec` re-asserts it anyway, because the form is not the only way to reach the action.
- **Required and optional attributes make different promises.** The detail read view and editor show both, but optional values are labelled „Beschreibend, nicht geprüft“. They remain absent from `FILTER_VISIBLE_FIELDS` and from matching: visibility must not masquerade as enforcement, and editing one must not discard recorded match decisions.
- **An edit discards the product's match decisions, and that is not optional.** `handleOffer` consults `findDecidedMatch` *before* classifying, so an offer accepted while the specification could decide nothing stays accepted forever — every constraint added later is stored, displayed, and never applied. No error. `updateSpec` therefore deletes the product's `matches` when a field in `FILTER_VISIBLE_FIELDS` ([src/lib/spec.ts](src/lib/spec.ts)) changed. Both verdicts: an edit can loosen, and a kept rejection hides offers just as silently. A filter rejection persists nothing — only a *user's* rejection does, which is exactly the one that would hide an offer forever.
- **Invalidation is decided by what changed, not by which function was called.** That is why `updateThreshold` can be a caller of `updateSpec` and still not invalidate: a changed price target says nothing about whether an offer is the product.
- **A discriminating edit closes the specification question** with `decision: "spec-amended"` — the enum value the review queue reserved and never wrote. Only when `isDiscriminating` is true afterwards; otherwise the queue would empty and refill on the next run. Questions about individual offers are never closed by an edit.
- **One guard, both paths.** The rules that Zod cannot express — an uncheckable `requiredAttributes` key, the search-query cap — live in [src/lib/spec-guard.ts](src/lib/spec-guard.ts). `src/lib/llm/guard.ts` re-exports them. A typed key is not safer than a generated one, and a select element is an affordance, not a boundary.
- The `@app/*` path alias points at the `app/` tree, for client components importing Server Actions.
- The Anthropic model IDs in the implementation plan (`claude-opus-4-8`, `claude-haiku-4-5`, `claude-sonnet-4-6`) are from an earlier draft. Check the current model lineup before wiring them in rather than copying those strings.
- `max_tokens` is required on every Anthropic call, and the model is stateless — resend the full history including `tool_result` blocks each turn.
