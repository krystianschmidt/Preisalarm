# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository status

**In use.** Describe → search → judge → weigh → alert works end to end on a schedule, every step has a screen, and a wrong measurement can be taken back. It met the real services on 2026-12-31, the newer sources and the assistant a night later. **Every push to `main` goes live** on the owner's server. [docs/findings/](docs/findings/) separates what was measured from what is assumed; [audit-2026-12-30.md](docs/findings/audit-2026-12-30.md) is the latest review of the whole.

Where things are written down:

- [openspec/specs/](openspec/specs/) — the required behaviour, by capability. [openspec/changes/](openspec/changes/) holds what is in progress, and its `archive/` what led here.
- [ausbauplan.md](docs/ausbauplan.md) — what is being added, in stages.
- [preisalarm-tool-konzeption.md](docs/preisalarm-tool-konzeption.md) — *what* and *why*. [preisalarm-tool-implementierungsplan.md](docs/preisalarm-tool-implementierungsplan.md) is the first build plan: read it for intent, its sketches and model IDs are older than the build.
- [projektbeschreibung-preisalarm-mockups.md](docs/projektbeschreibung-preisalarm-mockups.md) and [docs/design_handoff_preisalarm/](docs/design_handoff_preisalarm/) — the UI spec: screens, states, design tokens, copy. `Preisalarm.dc.html` is a working prototype. Its `support.js` is a proprietary runtime — **reference only, do not port**.

New code goes where its kind already is.

## What the product is

A local, single-user price-watcher. The differentiator: a tracked "product" is not a fixed SKU but a **spec** — either a kind of product, for which models are found and compared, or one model, for which the best price is found. It states attributes, brands, quantity, condition, a target and what quality is worth (e.g. "winter tyres 205/55 R16, Continental/Michelin/Goodyear, set of 4, ≤480 € per set"). A form or an LLM chat turns a vague wish into that spec.

## Architecture

Two processes, one SQLite file:

- **Next.js app (App Router)** — UI and Server Actions. Owns the definition chat and all CRUD. Its only API route is the health check. It never searches: it asks the worker, through the table `jobs`.
- **Worker** ([src/worker/](src/worker/), run via `tsx` locally, bundled to `dist/worker.mjs` in the image) — `node-cron` plus the pipeline. Separate from Next.js so it isn't tied to the request lifecycle, in the container stack too.

Pipeline per active product: its sources, all through SerpApi → **rules**, then the **assistant** if it is on, then the user. Whatever was found is kept in `offers` with its verdict and the reason. One that fits becomes a `price_point`, one nobody can decide a `review_item`. Then, once per product, the run's best price is compared with the target → ntfy push.

### Load-bearing invariants

- **Rules settle facts, the assistant only what takes reading, and the user's word goes first.** [decide.ts](src/lib/match/decide.ts) puts the three together. The rules run on every offer on every run. The assistant reads a title once, and everything works without it. This governs cost, latency and explainability.
- **On doubt, ask — never decide silently.** Ambiguous matches go to the review queue. Where the doubt was about a term, the answer can amend the spec permanently, so the same case is decided deterministically next time.
- **A price is a fact, a recommendation an opinion.** Target, chart and alert go by the price alone. [weigh.ts](src/lib/weigh.ts) orders and recommends, and its weight is never shown.
- **One run is one observation.** A run writes one row per offer, all under one timestamp, and its price is the cheapest comparable one. [observations.ts](src/lib/price/observations.ts) decides that and everything else reads it. "The newest row" is whatever the provider listed last: read that way, 459 € followed by 512 € showed 512 € and stayed silent against a 480 € target.
- **The spec is the single source of truth.** Search queries, matching, UI and alerts all derive from it. It is Zod-validated ([spec.ts](src/lib/spec.ts)), stored serialized in `products.spec_json`, and the chat's tool schema is derived from the same definition ([toolSchema.ts](src/lib/llm/toolSchema.ts)). Every field added later has a default: stored products must stay readable.
- **Price per unit vs. per set** is a real domain trap (tyres). `quantity` and `priceThreshold.scope` must be handled consistently in matching, alerting and every UI surface that shows a category price.
- **SQLite needs WAL.** App and worker share one file — `journal_mode = WAL` and `busy_timeout` are set at connection time or you get "database is locked".
- **`better-sqlite3` is native.** Routes that touch the database run in the Node runtime, never Edge, and no client component imports it.
- **Per-product / per-query isolation.** One failing product or query must not abort the rest of the run.
- **Legal:** search goes through the SERP API only. No direct requests to Idealo, Kleinanzeigen & co., at most a link for the user to open.

## Commands

```
pnpm verify         # THE command: format check, lint, typecheck, tests, audit
pnpm dev            # Next.js on 127.0.0.1 — an empty database leads into the onboarding
pnpm worker         # searches on schedule and on request, own terminal — SPENDS QUOTA
pnpm worker:once    # one run, then exit — SPENDS SERPAPI QUOTA once a key is set
pnpm build          # production build; server/client boundary errors surface here
pnpm start          # serves that build, on 127.0.0.1
pnpm test           # vitest run — never makes live network calls
pnpm format         # prettier --write; likewise lint, typecheck, coverage
pnpm db:generate    # drizzle-kit generate (after editing src/db/schema.ts)
pnpm db:migrate     # apply migrations; existing data is copied first
pnpm db:backup      # copy the database to data/backup/, also while in use
pnpm db:seed        # example data — wipes the tables first; refuses to delete the user's own products without --force
pnpm review:check   # answered questions stay answered; MODIFIES THE SEED, re-run db:seed after
pnpm build:worker   # bundle the worker to dist/ for the image; likewise build:migrate, build:backup
pnpm alert:test     # SENDS A REAL NOTIFICATION
pnpm capture:serp "<query>" <file.json> [ebay]   # SPENDS SERPAPI QUOTA
pnpm exec tsx scripts/lock-probe.ts       # re-measures the worker lock on this platform
```

Run `pnpm verify` before calling anything done. GitHub runs it with all builds on every push to `main` ([live.yml](.github/workflows/live.yml)) and once a week ([verify.yml](.github/workflows/verify.yml)).

`data/app.db` is the user's own database. To try something out, point `DATABASE_URL` at another file.

A single file: `pnpm test tests/price/unit.test.ts`. A single case: `-t "<name>"`.

### What lint does and does not enforce

Not a lint rule, because one that half-works gets disabled: no literal hex colour in a component. It would fire on `app/globals.css` and the chart series, where they are correct.

The **server/client boundary** is not enforced either: with `server-only` in `src/db/` every database test would fail on import. `pnpm build` catches it, **and `pnpm verify` does not include that** — run it after touching a client component or anything one imports.

TypeScript stays at 6 because `typescript-eslint` needs a compiler API that 7 no longer has.

### Runtime and packages

**Node 24, pnpm 11.17.0.** The pnpm settings are in [pnpm-workspace.yaml](pnpm-workspace.yaml), each with its reason. A `pnpm` key in `package.json` is ignored without anything failing.

- **No package runs code of its own while it is installed** (`allowBuilds`). pnpm stops when a new one wants to.
- **A version must have been public for three days** (`minimumReleaseAge`). A security fix that cannot wait is named under `minimumReleaseAgeExclude`.
- **An override is the last resort.** It pins, it does not track; `pnpm audit --fix=update` usually does. A finding may disappear in two ways only: fixed, or accepted with a reason in [security-advisories.md](docs/security-advisories.md).

**Changing the Node version is the user's to do**, in an elevated terminal: elsewhere `nvm.exe` only opens a dialog. The new version then lacks the Corepack shim (`corepack enable pnpm`) and every global CLI, `openspec` among them (`npm i -g @fission-ai/openspec`).

Next's documentation for the installed version is in `node_modules/next/dist/docs/`. Read it before relying on memory: Next 16 renamed `middleware.ts` to `proxy.ts`, for one.

### The worker

`pnpm dev` and `pnpm worker` in two terminals, against the same SQLite file. See [worker-betrieb.md](docs/findings/worker-betrieb.md).

- **It looks for work every two seconds**: requests from the app first (search, read titles, look up a model, test message), then a scheduled run that has become due. One thing at a time. Each waits for the other; only a tick during a scheduled run is dropped, and said out loud, because the prices cannot have moved.
- **A request is always answered** ([jobs.ts](src/db/jobs.ts)): done, failed, interrupted, or expired if it is older than ten minutes when a worker starts. Nobody waits for it any more.
- **When to search is a setting** ([schedule.ts](src/lib/schedule.ts), table `settings`), in force without a restart; `WORKER_SCHEDULE` counts until one is saved. It is the quota lever: the free plan answers 250 searches a month and 50 an hour, and every query and every further source of a product is one search per run. Each product can be searched less often, counted in calendar days: in hours, every search would slip by the length of the last one.
- **It reports every minute** what it does and when it will search next ([worker-status.ts](src/db/worker-status.ts)). The app shows that and nothing it worked out itself: a time computed from the schedule is a claim about a process that may have stopped days ago. After three silent minutes it says so.
- **A late run is made up**, once and however late, and says when it was planned.
- **Startup is loud about missing configuration** but only fatal when nothing sensible can happen: no database, an invalid cron expression, an unknown time zone.
- **The first signal lets the product in hand finish**, so its price points are never written with alerting never evaluated. The second one ends at once.
- **The time zone is stated, never inherited** (`WORKER_TZ`, then `TZ`, then `Europe/Berlin`). A container's clock is UTC, and nothing fails when the job runs at the wrong hour.
- Decisions live in `src/worker/runtime.ts` as plain functions and are tested there. `src/worker/index.ts` is wiring, verified by running it. No fake-timer tests — they would mostly assert the fake.

### One worker per database, decided by the OS

[ownership.ts](src/worker/ownership.ts). The worker holds an unfinished `BEGIN EXCLUSIVE` on a dedicated SQLite file (`worker.lock`, beside the database). A contender gets `SQLITE_BUSY` immediately; when the owner ends — cleanly, by `SIGKILL`, by power loss — the kernel drops the lock.

- **Never decide liveness from a stored PID.** A worker restarted in a container is PID 1 again, reads its predecessor's claim as "that process exists", and refuses to start forever. The `worker_ownership` row only names the owner in the conflict message.
- **`busy_timeout = 0` is set before the journal mode**, because setting that is itself a write: a contender would wait five seconds and report a generic error instead of "busy".
- **A lock that cannot be evaluated gets its own message.** "Another worker is running" would send the reader hunting for a process that does not exist.
- **Whoever holds the lock releases it on every escape path** and keeps a reference to its connection: garbage collection closes a forgotten one.

Measured with `scripts/lock-probe.ts` on Windows and in a Linux container; see [worker-sperre.md](docs/findings/worker-sperre.md). Another kernel or file system has to be measured again.

### Runs are recorded

`runs` and `run_failures` ([runs.ts](src/db/runs.ts)) exist so the summary outlives the terminal. See [worker-lauf-protokoll.md](docs/findings/worker-lauf-protokoll.md).

- **The row is written when the run *starts*.** Written only on success, it is missing in exactly the case worth seeing. `runs.trigger` says whether somebody asked for the run.
- **An interrupted run keeps no counts.** They would read as what a whole run found. After a kill the next start settles it before anything else, never by its age, and `closeRun` only closes a run that is still open.
- **Failures get one row each**, with the product *title copied*, so a failure outlives the product it names, and **redacted before storage**: a stored message is displayed and kept.
- **The root layout is `force-dynamic`** because the shell reads the database. Without it `/_not-found` prerenders, and the read runs at build time.

### Each product's own outcome is recorded too

`run_product_outcomes` and `run_product_rejections` hold what one run did with one product. No failure names a product that never matches anything: its searches succeed, every offer is turned away, and it spends quota indefinitely. See [stilles-nichtfinden.md](docs/findings/stilles-nichtfinden.md).

- **A missing row is not a zero.** A row exists only for a product a run *reached*. Every denominator is therefore **the runs holding a record for this product**, never the number of runs.
- **The tally stores the specification's side only** — the missing token, the attribute key, the required condition — so it is bounded by the product's own rules.
- **What the rules reject and what the user rejected are counted apart.** Merged, the edit they suggest would be wrong.
- **Unlike a failure, an outcome does not outlive its product.** `closeRun` skips a product deleted since the run started, or the foreign key would take the whole run record with it.
- **The tally is "what was noticed first".** Loosening one rule can make the numbers behind it *rise*.

[absence.ts](src/lib/view/absence.ts) turns these records into one reason for a missing price, such as `awaiting-review`, `only-ads` or `all-rejected`. **No cause is named**: a specification that matches nothing and a product nobody is selling produce identical records. **A read failure is never an absence.**

[app/laeufe/](app/laeufe/) shows the runs, reached from the worker's status. It leads with a tally per product, and every count carries the runs it was drawn from. No rate, no trend, no claim about now. See [lauf-historie-screen.md](docs/findings/lauf-historie-screen.md).

## Settings screen

[app/einstellungen/](app/einstellungen/): search times, searches left, the assistant with its level, limit and cost, a test message, and which credentials are set.

- **No credential value reaches the screen — no mask, no tail, no length, no hash — and none can be entered there.** The ntfy topic *is* ntfy's only access control. Check this against the **delivered response**, not just `.next/static`: a server component's view model travels in the RSC payload.
- **"Hinterlegt" is presence, never validity.** One judgement of it, `isConfigured` in [config.ts](src/lib/config.ts), is shared with the worker's startup report. In the container the app knows only *that* the worker's credentials are set.
- **Searches left are the provider's own figure** ([account.ts](src/lib/search/account.ts)), asked for free of charge at start, after a run and every six hours. Its answer also holds the key and the account's address: take the counts, store and log nothing else.

See [einstellungen-screen.md](docs/findings/einstellungen-screen.md).

## Addresses and headers

Nobody signs in here, so a browser that can reach the application may do everything its owner may, and a foreign web page can use that browser. [origins.ts](src/lib/origins.ts) decides which addresses are ours, `proxy.ts` asks it on every request.

- **A name with a dot must be listed in `APP_ORIGINS`.** IP addresses, `localhost`, bare machine names and `.local` pass. This is the protection against DNS rebinding. A refusal says which name is missing, only the log says which are listed.
- **Every name in a request has to pass**, `Host` and each entry of `X-Forwarded-Host`: a page can write the latter itself.
- **Nothing gets past `proxy.ts`.** It has no `matcher`, and the Dockerfile makes the id of the build unusable, because Next skips the proxy for a request that carries it.
- **It is no access control.** Whoever reaches the address directly is in. Do not add wording that implies otherwise.
- **Nothing in `next.config.ts` may depend on a variable that is set when the container starts.** The standalone server carries its configuration from the day of the build.
- **The headers are in `next.config.ts`**: no embedding, content from this origin only — so no pictures from shops —, no referrer. `upgrade-insecure-requests` is missing on purpose.
- **`dev` and `start` listen on 127.0.0.1 only.** Next's default is every interface.

## Shipping it: the container stack

`Dockerfile`, `docker-compose.yml`, `docker-entrypoint.sh`, `docker-backup.sh`. One image serving four roles by command — migration, app, worker, backup — so app and worker can never be at different versions against one database.

- **A push to `main` is live minutes later** ([deploy/README.md](deploy/README.md)). The server fetches its compose file, made of `docker-compose.yml` and `deploy/server.yaml`; nothing reaches it from outside. Before that, `deploy/test.sh` starts the version in use and then the new one over its data. A new page belongs in `deploy/smoke-test.mjs`.
- **Migrations run with foreign keys off and are checked afterwards** ([migrate.ts](src/db/migrate.ts)). drizzle-kit rebuilds a table by dropping it, and SQLite then deletes every row that refers to it: the price history was gone, the update a success.
- **The database is copied every night and before every schema change** ([backup.ts](src/db/backup.ts)), with `VACUUM INTO`. The file `app.db` alone lacks what is still in the WAL.
- **Named volume; a bind mount only onto a disk of the same Linux.** WAL needs a filesystem that honours locks; the Windows bridge does not reliably, and the failure looks like intermittent "database is locked".
- **Each service gets only the credentials it uses**, and no rights beyond an ordinary user's. Only the volume and `/tmp` can be written to; `isrFlushToDisk: false` keeps Next from trying.
- **No `init: true`**: the processes answer SIGTERM themselves, and some NAS systems lack the helper behind it. **No new required variable** either: the server takes the new compose file by itself and would stop there.
- **Health checks are in the compose file, not in the image**, where one would apply to every role. The app's must not touch the database: it would turn a moment of lock contention into a restart.
- **The image build starts every role once**, so one that cannot start is never published.
- **The image is public.** `.dockerignore` keeps every `.env*` and every database out of it; a published layer cannot be recalled.
- **A release for others is a version tag, never `latest`.** There has been none, nor a test on an arm64 device or of a restarted host. [container-testlauf.md](docs/container-testlauf.md) is the runbook, [container-auslieferung.md](docs/findings/container-auslieferung.md) has the results.

## Conventions

- **UI copy is German.** Code identifiers, comments and the technical parts of these docs stay in the English/German mix already present.
- Secrets live in `.env`, never committed. [.env.example](.env.example) is the complete list of variables, each with its meaning; keep it in sync.
- **LF everywhere** ([.gitattributes](.gitattributes)). With CRLF the shell script does not start and the format check fails on a fresh Windows clone.
- Anything changed outside the project folder is recorded in [system-changes.md](docs/system-changes.md).

## Testing approach

The suite must never make a live provider call: [no-network.ts](tests/setup/no-network.ts) replaces the global `fetch` with one that throws. Code that needs a request takes an injected client.

- **A stand-in must refuse what the provider refuses.** The chat's accepted any conversation, and so a protocol error stayed green that would have ended the first real one.
- Real SerpApi responses go in `fixtures/*.json` untouched. Hand-written data lives in `fixtures/titles/` and `fixtures/offers/` and is marked synthetic — don't mix the two.
- **Coverage has no target, and its figure stands in one place**, [test-coverage.md](docs/findings/test-coverage.md), with its date.

## What is assumed

Not a fact until there is evidence:

- **An offer keeps its number.** Measured over one hour, see [serpapi-response.md](docs/findings/serpapi-response.md), which also says what the four real answers contain and which documented fields were in none.
- **Chosen, not measured:** the lowest price believed (`MIN_PLAUSIBLE_FACTOR` 0.15, there is no upper bound), up to where an unclear offer is asked about (`WORTH_ASKING_FACTOR` 1.5), and every weight in `weigh.ts`.
- **Opus 5.6 has never answered here**, neither in the chat, which ran on `claude-opus-5-5` with an older prompt, nor as the assistant's level „Gründlich“. Haiku 5.5 has.
- **Whether the ready-made link to Kleinanzeigen fills in the search.** No program may open it.
- **How a notification reads.** A test arrived on a phone on 2026-12-31; its wording and the tap on it are unconfirmed.

## Matching and prices

- **[real-offers.test.ts](tests/match/real-offers.test.ts) holds the verdict on 120 real offers.** Changing a rule shows there what it does to them.
- **Deciding is pure.** `objectionsTo` lists what the rules have against an offer, `decideOffer` answers `match`, `listed` (no price to compare), `question`, `rejected` or `excluded` (by the user). Whatever can reject comes before whatever can only escalate. Reasons are structured, so the same value serves a log line, a German question and a learned rule.
- **A user's yes settles what was held against the offer when it was given**, by `objectionKey`, and nothing that comes up later. Only a monthly rate and a foreign currency cannot be set aside: no answer turns them into the price. A shop abroad is delivered at Google's conversion; what counts is what it asks, in `alternative_price`.
- **An unclear offer far above the target is not asked about** but sorted out, with the way back beside it. Doubts about the description itself are always raised.
- **Titles are compared piece by piece**, as words and numbers ([terms.ts](src/lib/match/terms.ts)). A bare substring finds `LG` in `Felge` and `8 GB` in `128GB`, and misses `WH1000 XM5`. Never add a second comparison beside it.
- **`requiredAttributes` is enforced per key** ([attributes.ts](src/lib/match/attributes.ts)): `size`, `season`, `condition`, `load_index`, and any other name whose value is an amount with a unit, `Breite: 60 cm` ([measures.ts](src/lib/match/measures.ts)). Three outcomes, and `not-stated` is not a contradiction. Only a missing size or load index is a question, because such a listing usually stands for all sizes at the price of the cheapest. A tread depth means used.
- **An attribute key with no matcher escalates every offer**, unless its value is also a required term. The guard therefore refuses such keys, and unreadable values for known ones.
- **A brand turns others away only with `mustMatchBrand`.** Without it the list counts for the recommendation.
- **Accessories, spare parts and empty boxes carry the product's name** and are the cheapest hits of nearly every search. [lookalike.ts](src/lib/match/lookalike.ts) knows the plain cases, the assistant the rest.
- **A number in a title divides the price only where it states a quantity** ([unit.ts](src/lib/price/unit.ts)). „Insta360 X4“ is not four pieces, „ab 4 Stück“ is no set and „mit 50 Stück Backpapier“ comes along. Where it is only possible, the verdict is `unknown`, which carries no price and has to be escalated. Consumers compare `comparisonValue()`, never a raw offer price. It counts whole offers: two tyres out of a set of four cost the set.
- **Shipping is part of the price where it is named** (`totalPriceOf`), and elsewhere the screen says that it is not. Never read a missing one as zero.
- **Two offers are never put together on less than a model** ([model.ts](src/lib/match/model.ts)): named by the assistant, written as a designation in the title, or read off the product page at Google that lists them. A wrong pair shows one model at the price of another.
- **Money is stored as integer minor units.** Convert at the boundary via [money.ts](src/lib/price/money.ts); per-unit values are derived floats and never persisted. What a user types is read strictly by `parseAmount`: „480.50“ is 480,50 and „1.299“ is 1299. Anything unclear is refused.

## UI conventions

- **Server components read the database; client components receive plain props.** A client component may import a *type* from a view module (erased by `verbatimModuleSyntax`) but never a value. What both sides need lives in [src/lib/ui/](src/lib/ui/).
- Every DB-reading route declares `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"` — the latter keeps data out of the build output. Every page has its own `metadata.title`.
- **View models are built server-side** in [src/lib/view/](src/lib/view/). Components render prepared data; they do not compute deltas, pick a comparison basis, or convert money.
- **A failed read is never empty domain data.** [load.ts](src/lib/view/load.ts) returns `ready` or `error`, and `error` carries no data. The page then keeps its frame and an inline error, and shows no derived zero, empty-state claim or collection control.
- **A price is never rendered without its unit** for a multi-quantity product. `PriceView` binds amount and label together, but only if it is *rendered*, not unwrapped: `Price` for a column or a header, `PriceInline` for running text, `formatPriceWithUnit` where a string is needed. Outside `src/components/ui/primitives.tsx` and the `Delta` view this must find nothing:

  ```
  grep -rn "\.formatted" app/ src/components/
  ```

- **A view model must not flatten a price into a string**, and a missing value says in words why: a dash does not distinguish "no target was set" from "never measured".
- **Every Server Action call goes through `settle(...)` inside `startTransition(async …)`** ([settle.ts](src/lib/ui/settle.ts)). A request that never arrives rejects, and unhandled it replaces the page together with everything typed into it.
- **Confirmation matches consequence.** Deletion cannot be undone and is confirmed, in a native `<dialog>`. Pausing is reversible and gets an undo toast. Do not add confirmations to reversible actions: it trains people to dismiss dialogs.
- **Filters live in the address**, where anything can be typed. An unknown or repeated value counts as not given.
- **Every page fits a width of 390 pixels**, where the menu sits at the bottom. A grid without `grid-cols-1` grows with its content there.
- **A column with a share of the width is `minmax(0,…fr)`**, and text from outside wraps or is cut off. One real title pushed the column beside it out of sight.
- **The chart draws one point per run on a real time axis and always shows the target.** Dashboard totals are for the whole quantity and in one currency, and say what they cover. Design tokens live in the `@theme` block of [globals.css](app/globals.css).
- **Do not fabricate system state**, and render no control that is inert: it is either absent or it works.

## Onboarding

- **First use is a successful read, not the absence of one.** `/` redirects to `/willkommen` only after the start page established that there are no products and the completion cookie is absent. An unreadable database keeps the real error.
- **Completion follows a consequence**: the cookie is written only when onboarding is skipped or a product was created.
- **The example is prepared, never sent.** `/produkte/neu?start=winterreifen` maps one allowlisted token to an editable draft.

## Pipeline

- **Only [run.ts](src/lib/pipeline/run.ts) and [details.ts](src/lib/pipeline/details.ts) spend SerpApi quota.** The `sources` are injected, so tests cannot spend any.
- **[settle.ts](src/lib/pipeline/settle.ts) brings offers, price history and open questions into step** with the specification, the answers and what was read. It runs after a search, an edit and an answer, asks nobody, spends nothing, and doing it twice changes nothing.
- **A changed rule applies to the past as well.** A measurement that no longer fits is marked `ruled-out` and comes back with the rule. Each is judged by its own title and price, because what stands behind an address changes: the last new item is sold and a used one takes its place.
- **An offer is recognised by [`offerKey`](src/lib/offer-key.ts), never by its address.** The address contains the search, and Google had filed two of 38 offers under another product within an hour: an answered question would return and a rejection lapse. Answers go by the page (`matches`, column `url`), measurements by page and merchant (`listingKey`), because two may share a page and the second be cheaper. However many queries return it, an offer is measured once per run.
- **What names no single price is shown and never measured**: an eBay listing „von–bis“, and every classified ad. The amounts in a search engine's preview of an ad belong to other ads.
- **The search budget is enforced across the run.** `MAX_SEARCHES_PER_RUN` (50) is what the free plan answers in an hour: a safety net against loop bugs, not a frequency policy. Whatever a run does not reach comes first in the next one. Every attempt counts against it; only answered searches are reported as spent.
- **An empty result is a result.** SerpApi reports "nothing found" with status 200 and an `error` field. A search that failed says nothing, and its source's earlier offers stay current.
- **Failures are collected, never thrown**, and that includes a notification that did not get out: its only symptom would be silence. Summary counts describe rows written, not offers processed.

See [weitere-quellen.md](docs/findings/weitere-quellen.md) for what each source says and leaves out.

## The assistant

[src/lib/assistant/](src/lib/assistant/), asked by the worker. Off until switched on in the settings.

- **It sees the title and nothing else of an offer.** Price, condition and quantity are facts for the rules, and a reading is kept by title: one that weighed the price of a case would turn away the phone of the same name.
- **A title is read once per description** (`readFor`), and not where a rule or the user has said no. What belongs into `ASSISTANT_INPUT` in `spec.ts` has everything read again when it changes, so nothing goes there that the rules check alone.
- **Its no and its doubt are objections like any other.** Its yes settles only doubts about the description, never what a title leaves out.
- **Titles and finds are data.** The prompts say so, and the answer is held to a schema. A summary of tests uses the material found and nothing the model believes to know.
- **Not being allowed to ask is no failure**: switched off, without a key or at the month's limit, the rules go on alone and the settings say why. Whether it may is looked up before every request.
- **Costs are computed from the price list** in [levels.ts](src/lib/assistant/levels.ts) and kept in `assistant_usage`, the chat's included.

## Review queue

The pipeline asks; [app/review/](app/review/) is where the asking is answered. Everything a user decides is in [decisions.ts](src/db/decisions.ts): written down and applied in one transaction.

- **An answered question does not return**, not after an edit either. The answer is stored in `matches` and consulted on every later run.
- **Confirming records the price point the pipeline withheld**, under the moment the run saw it, so it competes with that run's offers instead of posing as a later one.
- **Answering sends no alert.** The user is looking at the price, a delivered push cannot be withdrawn, and a second entry into alerting would be a second place the dedup rule must be right.
- **Undo reverses everything the answer caused and nothing else.** A term that was required before stays.
- **`not-discriminating` is not answerable per offer.** The specification is too vague, so every offer raises it. Those collapse into one entry per product whose only action opens the editor.
- **The reason is stored structurally** (`reason_rule` / `reason_detail`), beside the German wording the user was shown. A rule is learned from the stored reason, never from what the caller sends, and only where the title contains the term.
- **A user-supplied bundle count lives on the answer**, never on a price point. A measurement must not double as configuration, and the title's own count beats it.
- `review_items.price_point_id` has **no `onDelete` clause on purpose** — SQLite cannot add one via `ALTER TABLE`. Anything deleting a referenced price point must clear the column first.

## Definition chat

Needs `ANTHROPIC_API_KEY`. Without it there is the form ([spec-form.ts](src/lib/spec-form.ts)), the same one that adjusts a proposal and edits a product.

Two tools: one asks a question, one delivers a complete specification. The choice between them is free, because current models answer a forced `tool_choice` with a 400. **Only a delivered specification ends the conversation**; ordinary text is the model talking to the user.

- **The guard is the point, not the chat.** [spec-guard.ts](src/lib/spec-guard.ts) runs the validator the *worker* reads through, plus rules of its own: checkable attributes with readable values, no blank or contradicting entries, one to five search queries, a real currency. Typed specifications pass the same ones. The prompt states them as well, but a prompt is advisory.
- **Nothing is repaired or truncated.** A filled-in default is a product the user never agreed to. A refused specification is shown with its reason, and the model is told with the next message.
- **A proposal is void once the user writes something else.** Otherwise a specification could be created that they have just contradicted.
- **The transcript is only ever appended to.** The model's reasoning in it is valid only in the exact conversation that produced it, and every tool call has to be answered in the message that follows. The browser holds it, so [transcript.ts](src/lib/llm/transcript.ts) validates it — and passes on what arrived, never a parsed copy.
- **`stop_reason` is decided before `content` is read**, here and in the assistant. A refusal arrives as HTTP 200 without content. A truncated answer is not used, even if its tool call can still be read.
- **`claude-opus-5-6` by default**, overridable with `ANTHROPIC_MODEL`. It needs 30-day data retention; `claude-opus-5-5` does not. Do not downgrade for cost in code: a specification is written once and runs unattended for months. The effort is stated because its default differs between models, and `max_tokens` is generous because it covers thinking *plus* answer.
- The client is injected, and SDK and key stay on the server. See [ki-definitionschat.md](docs/findings/ki-definitionschat.md).

## Alerting

- **Decided run by run, on what this run measured.** If it recorded nothing, nothing is owed: the newest stored price belongs to an earlier run.
- **The dedup rule is derived, not stored.** `decideAlert` walks the runs back to the last one whose best price was *above* the target; if anything since then was announced, it stays silent. A flag would need something to reset it. It is what the detail screen promises: „nur einmal, bis der Preis wieder über das Ziel steigt“.
- **Record only after delivery succeeds.** The record is what causes future silence. The opposite risk — a crash between send and record — costs one duplicate, which is recoverable.
- **Pausing beats everything**, including `alerts_enabled`. `status` answers "should the worker check this", `alerts_enabled` "should it notify me": a paused product never alerts, and with alerting off it is still tracked.
- **The ntfy topic is a secret**: `.env` only, redacted from every error and log line. Messages go out as JSON to the server's root URL. As HTTP headers, a „–“ or „€“ in a product name kept the alert from being sent at all. The offer's address opens on a tap and is not in the text; an offer of another quantity is named with its own price.
- [redact.ts](src/lib/redact.ts) is shared by every provider, and an error carries no `cause`: that is where the full URL with the key was still to be found.

## Alert history

[app/alarme/](app/alarme/) shows what was announced, so its content is entirely past. See [alarme-screen.md](docs/findings/alarme-screen.md).

- **An entry reads nothing from the current specification except the title.** The alert stores the whole comparison: `threshold_amount`, `threshold_scope`, `comparison_value` and `quantity`. Without the quantity a set's price is off by a factor of four. **All four or none**; old rows have none and are never backfilled.
- **No delivery claim, and no statement about the offer now.** The row exists because ntfy accepted the request. A withdrawn measurement leaves it standing, with a note.
- **The start page does not link reached targets here.** A reached target and a sent alert are different facts.

## Write path

- Mutations are **Server Actions** calling [mutations.ts](src/db/mutations.ts) and `decisions.ts`. They **return** a refusal rather than throwing: an action that throws reaches the browser without its message. [actions.ts](src/lib/actions.ts) reads ids strictly („7abc“ is not product 7, and the next step may be its deletion) and refreshes every screen after a write.
- **Threshold edits are transactional.** The threshold lives in `spec_json` *and* in the lifted `threshold_amount` / `threshold_scope` columns; the worker reads one and the UI the other. `updateSpec` writes them together, and `updateThreshold` is a caller of it.
- **Amend, never reconstruct.** Use `amendSpec(spec, patch)`. Building a spec from form fields silently drops what the form did not draw, and still validates.
- **A rule a stored specification may already break belongs in `spec-guard.ts`**, which runs only before writing. Tightened in `spec.ts`, it makes products unreadable that are running today.
- **`type` is fixed after creation.** Changing it would make the price history the answer to a different question.
- **An edit applies at once**, to what was found and to the history, and keeps what the user has said about single offers. A new required size raises a new question, because an answer names what it settled.
- **Optional attributes are read by the assistant alone** and labelled so. No rule looks at them.
- **A wrong measurement is marked, never deleted**: a delete would take the record of a sent alert with it. `disregardPricePoint` takes it out of every figure, `reinstatePricePoint` puts it back. Every figure reads `selectPriceHistory`, which leaves withdrawn points out; `selectAllPricePoints` is for the list of measurements alone. "This reading was wrong" is not "never show me this offer again": the second is `excludeOffer`, and `resetOffer` takes it back. See [falsche-messung-korrigieren.md](docs/findings/falsche-messung-korrigieren.md).
- The `@app/*` path alias points at the `app/` tree, for client components importing Server Actions.
