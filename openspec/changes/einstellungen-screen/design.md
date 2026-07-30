## Context

`describeStartup(env, databaseOpened, schedule)` in `src/worker/runtime.ts` already answers "is this configured" per credential and formats the answer as console lines. It is pure, tested, and reaches only the terminal.

Configuration lives in `.env`, which both processes read: Next.js loads it from the working directory, the worker loads `PROJECT_ROOT/.env` itself because it is plain `tsx`. In normal use that is one file.

`runs.searches_used` has existed since the run record landed. It is the first and only count of spent searches anywhere in the system. Two things spend quota without going through it: `pnpm capture:serp`, which exists precisely to make one metered request by hand, and every run from before the table existed.

The sidebar's `NavEntry` already models availability, and the Einstellungen entry is the last one still marked unavailable.

## Goals / Non-Goals

**Goals:**

- A user of the web application can find out why nothing is happening, without reading a terminal.
- What has been spent is visible, and what that figure does *not* cover is visible with it.
- No secret is rendered, transmitted to the browser, or logged.

**Non-Goals:**

- **Editing configuration.** Below.
- **A remaining-quota figure or a progress bar.** Below.
- **Testing a credential by using it.** A "check connection" button spends a metered search to answer a question the screen is not being asked. Presence is what the screen reports; whether the key is *valid* is answered by the next run, and now visible in the run record.
- **Reporting the worker process's configuration.** The screen reports what the application process can see. See the risk below.

## Decisions

### Presence only — no value, no mask, no tail

Each credential renders as configured or missing. Nothing derived from the value is shown.

*Alternative rejected:* a masked form like `prei…9x2q`, which is conventional and reads as helpful. It is wrong here for a reason specific to this project: **the ntfy topic is the only access control ntfy has.** Anyone who learns it can read every price alert, which reveals what the user is shopping for and when. A four-character tail of a self-chosen, memorable topic is a real clue, and the value would additionally be sitting in the HTML of a rendered page.

*Alternative also rejected:* showing a length or a hash. Both are value-derived, both narrow a guess, and neither answers a question the user has.

*Protects:* "The ntfy topic is a secret. Same treatment as the SerpApi key: `.env` only, redacted from every error and log line." A screen is a worse leak than a log line, because it is rendered on demand.

### The worker's judgement is shared, not reimplemented

Whatever decides "configured" for the startup report decides it for the screen.

*Alternative rejected:* a second check on the screen. It would start identical and drift — a whitespace-only value, an empty string, a placeholder left from `.env.example`. Two answers to "is this configured" is one answer too many, and the disagreement would surface as a screen saying everything is fine while the worker says nothing works.

The shared part is the *decision*, not the German console line. `describeStartup` keeps producing lines for the terminal; both it and the view model read one predicate per credential.

### Consumption is a floor, and says so

The screen shows searches spent and over how many runs, together with the date recording began, and never a remaining balance.

*Alternative rejected:* "noch 43 von 100 übrig". Three separate unknowns are folded into that sentence: the allowance is documentation rather than something this project verified, the reset date is unknown (a free tier that resets on the signup anniversary is not a calendar month), and the numerator misses everything spent outside the worker. A user who trusts it spends against headroom that may not exist — and the failure only shows up as searches that stop working.

*Alternative also rejected:* leaving consumption out entirely until it can be exact. The lever exists (`WORKER_SCHEDULE`), the documentation calls it the main one, and a floor is genuinely actionable: if the floor already exceeds the allowance, the schedule is definitely too tight.

*Protects:* "Do not fabricate system state", in the arithmetic rather than the prose.

### Read-only

The screen states where each value lives and does not change it.

*Alternative rejected:* an edit form writing `.env`. It means accepting credentials over an HTTP request and writing them to disk from a request handler — for a single local user whose editor is already open at that file. The convenience is small and the failure modes are not: a partial write, a value with a newline, a `.env` that no longer parses, and a running worker that keeps the old value anyway because it read the file at startup.

*Consequence:* the schedule is displayed and not editable, which matches the rule that a control is either absent or it works.

## Risks / Trade-offs

**The screen reports the application's environment, not the worker's** → they read the same `.env` in normal use, but a worker started from another directory or with different variables would be invisible here. Mitigated by naming the source rather than implying a global truth, and by the run record: a worker without a key produces runs full of failures, which the shell already shows. Worth a line in the findings.

**A configured credential may still be invalid** → presence is not validity. The screen must not imply otherwise; the honest reading is "something is set here", and the last run's outcome is the evidence of whether it works. That pairing is why the consumption block and the failure count belong on the same screen.

**The consumption floor becomes stale as a claim** → it is anchored to the earliest recorded run, which is displayed with it. If the records are wiped by `pnpm db:seed`, the anchor moves and the figure honestly shrinks.

**One more screen reading `process.env` server-side** → it is a server component and the values never cross to the client. The build is what catches a violation here, as it has before.

## Migration Plan

No schema change, no migration. The aggregate is a query over existing rows.

1. The shared configured-or-missing predicate, extracted with the startup report's tests still passing.
2. The runs aggregate and its earliest-run anchor.
3. The view model, then the screen, then the sidebar entry — so the entry never leads to a page that is not there.
4. `pnpm db:seed` writes one run already; the consumption block therefore has a value on a fresh database.

Rollback is marking the sidebar entry unavailable again.
