> **No key, no quota, no schema.** The tables exist and the seed fills both outcomes — a completed run with one failure and an interrupted one — so there is something to look at from the first `pnpm db:seed`.
>
> **The point is recurrence.** A reverse-chronological list of runs is the obvious build and answers the wrong question. `run_failures` is one row per failure *because* „which product fails every night" has to be answerable; a screen that only groups under runs leaves that table's shape paid for and unused.
>
> **Absent is not zero.** An interrupted run has no counts. Rendering them as zeros states it spent nothing, which is false — it spent work nobody counted. The settings screen already refuses this for the same numbers.

## 1. Plural reads

- [ ] 1.1 `selectRuns(db)` — newest first, with the counts and the outcome
- [ ] 1.2 Failures for a set of runs in one read, not one query per run
- [ ] 1.3 Failures grouped per product: how many, across how many runs, and since when
- [ ] 1.4 Group by the **stored title** as well as the id, so a deleted product's failures still group together
- [ ] 1.5 Test that an interrupted run comes back with null counts, not zeros
- [ ] 1.6 Test the recurrence count against several runs, which is the read the whole change exists for

## 2. The view model

- [ ] 2.1 `src/lib/view/runs.ts`, server-side; components render prepared data
- [ ] 2.2 Per entry: when, outcome, counts (or their absence), failure count
- [ ] 2.3 An absent count carries **why** it is absent, like `KeyFigure` does — the rule from the last change applies here first
- [ ] 2.4 Recurrence: product name, how often, over how many runs, since when
- [ ] 2.5 A product still present is linkable; a deleted one is named and not linked
- [ ] 2.6 No rate, no average, no trend — the records begin at an arbitrary date
- [ ] 2.7 Test the branches: nothing recorded, only interrupted runs, a deleted product's failures

## 3. The screen

- [ ] 3.1 `app/laeufe/page.tsx` with `runtime = "nodejs"` and `dynamic = "force-dynamic"`
- [ ] 3.2 Recurrence panel and run list; two panels answering „what keeps happening" and „what happened"
- [ ] 3.3 An interrupted entry looks different from a completed one, not like a completed one with zeros
- [ ] 3.4 A failure shows its query where it had one — two failures of one product can have different causes
- [ ] 3.5 No control that would re-run, retry or delete
- [ ] 3.6 Empty state as a state; error state consistent with the other screens
- [ ] 3.7 `app/laeufe/loading.tsx`

## 4. The way in

- [ ] 4.1 The sidebar's status block links here when at least one run is recorded
- [ ] 4.2 Do **not** add a navigation entry yet — decide that by having used the screen, and say which way it went
- [ ] 4.3 The link must not appear when nothing is recorded; it would lead to an empty state reached from a line saying nothing has run

## 5. Close out

- [ ] 5.1 `pnpm verify`
- [ ] 5.2 `pnpm build`
- [ ] 5.3 `pnpm db:seed`, then walk it: one completed run with a failure, one interrupted, and a recurrence count of one
- [ ] 5.4 Run `pnpm worker:once` twice against the seed — without a key every query fails, which produces real recurrence to look at
- [ ] 5.5 Delete a product that has failures and confirm they still name it
- [ ] 5.6 Record in `docs/findings/` what the screen refuses to compute, and the sidebar-entry decision from 4.2
- [ ] 5.7 Update `CLAUDE.md`
- [ ] 5.8 `openspec validate lauf-historie-screen --type change --strict`
