## Why

Three of this project's four capabilities are currently unusable, and the interface gives no indication why.

Without `SERPAPI_KEY` every run fails every query. Without `NTFY_TOPIC` a reached target notifies nobody. Without `ANTHROPIC_API_KEY` no product can be defined at all. Each of these is stated clearly — **in the worker's terminal output at startup**, where a user of the web application never sees it. On screen the symptom is a product list that never changes, which is indistinguishable from a quiet market.

The worker's own startup report already makes exactly this assessment: configured or missing, per credential, never printing a value. It is the right judgement in the wrong place.

The second gap is consumption. The SerpApi free tier is roughly 100 searches a month, `WORKER_SCHEDULE` is described in `.env.example` as "the main lever on search-quota consumption", and nothing anywhere counts what has been spent. Until now nothing could — but `runs.searches_used` now records it per run, so the total is derivable for the first time.

## What Changes

- **A settings screen** at the sidebar's last unavailable entry: which credentials are configured, the schedule, the search region, and where the database lives.
- **Presence, never the value.** No credential is rendered, not even partially masked. The ntfy topic is the *only* access control ntfy has — anyone who learns it reads every price alert, which reveals what the user is shopping for and when. A four-character tail is a meaningful clue on a self-chosen topic.
- **Search consumption from the recorded runs**: how many searches were spent, over how many runs, since recording began.
- **Consumption is reported as a floor, never as a remaining balance.** Two things spend quota outside the worker — `pnpm capture:serp` and any run that predates the `runs` table — so the figure is a lower bound by construction. A counter that under-reports is worse than none: it invites spending against headroom that is not there.
- **No allowance bar.** "~100 a month" comes from documentation, is plan-dependent, and nobody has verified when the month resets. A progress bar against an unverified denominator would turn two guesses into one confident-looking picture.
- **Read-only.** Editing `.env` from a browser form means writing credentials to disk from a web request. The screen says where each value lives instead.
- **BREAKING for the sidebar:** the Einstellungen entry stops being marked „bald".

## Capabilities

### New Capabilities

- `settings-view`: what the interface may say about its own configuration and consumption — what is shown, what is deliberately withheld, and why a number derived from incomplete records is presented as a floor.

### Modified Capabilities

- `ui-shell`: the Einstellungen entry becomes available. The requirement about unbuilt entries stays — it still governs onboarding.
- `run-history`: the rule that nothing may be claimed beyond what the records establish extends to figures aggregated from them. A sum over runs inherits every gap in the runs.

## Impact

- `src/lib/view/settings.ts` — the view model: configuration status, region, schedule, consumption.
- `src/worker/runtime.ts` — `describeStartup` already decides configured-or-missing per credential. The judgement should be shared rather than reimplemented, so the screen and the worker cannot disagree about what counts as configured.
- `src/db/runs.ts` — an aggregate over `searches_used`, plus the earliest recorded run, since the figure's meaning depends on how far back the records go.
- `app/einstellungen/` — the screen, `runtime = "nodejs"`, `dynamic = "force-dynamic"`.
- `src/components/shell/Sidebar.tsx` — one entry flips to available.
- `.env.example` — already documents every variable and why each is a secret; check it still matches what the screen names.
- No new dependency, no API key, no search quota. The screen only reads.
