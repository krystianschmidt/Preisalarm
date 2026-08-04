## Why

The run records answer a question nobody can ask.

`runs` and `run_failures` have existed since the worker got a log. Every run stores what it spent and produced; every failure stores its product, its query and its message, with the product's title copied so it outlives the product. The reason the failures table exists at all — rather than a serialized list on the run — is stated plainly: *"the question worth asking is not 'did something fail' but 'which product fails every night'"*.

Nothing can ask it. The only reader is the sidebar, which shows the **last** run in one line. A product that has failed on eleven of the last twelve runs and a product that failed once look identical there, and the twelve rows that distinguish them are on disk with no way to reach them.

This is the shape the run record was built to prevent, one level up. The worker used to print a careful summary that nobody could read after the terminal closed; now it stores one that nobody can read at all.

Two things make now the right moment. The seed produces both outcomes — a completed run with a failure and an interrupted one — so the screen has something to show on a fresh database. And the sidebar already tells the user something happened, without anywhere to go for the detail.

## What Changes

- **A run history screen**, newest first: when each run ran, how it ended, what it spent and produced, and its failures.
- **Recurrence is visible.** A failure list that only groups by run answers "what went wrong last night" and not "what keeps going wrong". The screen must make a product that fails repeatedly stand out from one that failed once — that is the question the table was shaped for.
- **An interrupted run reads as interrupted**, not as a run that found nothing. It has no counts at all, and rendering absent counts as zeros would turn "we do not know" into "nothing happened".
- **A failure keeps naming its product after the product is gone.** The title is stored on the failure for exactly this; the screen shows it and does not link where there is nothing to link to.
- **The sidebar's indicator links here.** It is the one place that already says a run happened.
- **No claim beyond the records.** No next run, no success rate over a period the records do not cover, no assertion that a failure is still current.
- **Not in scope:** re-running, retrying, or deleting a run. A run is a past fact; the only thing to do about a failing product is fix the product.

## Capabilities

### New Capabilities

- `run-history-view`: what the interface shows about past runs — what each entry states, how recurrence is surfaced, and what may not be inferred from a set of records that begins at an arbitrary date.

### Modified Capabilities

- `run-history`: the storage capability says failures exist so recurrence can be established without parsing prose. It does not say anything is obliged to establish it. That obligation belongs with the records, not only with the screen that happens to read them.
- `ui-shell`: the worker status indicator gains a destination. The requirement that it claims nothing beyond the records is unchanged and applies to the link as much as to the text.

## Impact

- `src/lib/view/runs.ts` — the view model: entries, their outcomes, per-product failure counts.
- `src/db/runs.ts` — reads for a list of runs and for failures grouped by product. `selectLatestRun` and `countRunFailures` already exist; this needs the plural forms.
- `app/laeufe/` — the screen, `runtime = "nodejs"`, `dynamic = "force-dynamic"`, plus its loading state.
- `src/components/shell/Sidebar.tsx` — the status block becomes a link. A new sidebar entry is a separate question the design should answer.
- `docs/findings/` — what the screen deliberately does not compute from an arbitrary window.
- No schema change, no dependency, no API key, no search quota.
