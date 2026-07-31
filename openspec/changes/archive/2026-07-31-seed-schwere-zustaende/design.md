## Context

`src/db/seed.ts` wipes the tables and writes four products, fourteen price points over seven days, four open review items, one alert without a recorded comparison, and one completed run with one failure. It prints a summary of what it made.

It is not test data in the usual sense. The coverage configuration excludes `src/components/**` with the reason *"covered by the build and by running it"*, and `CLAUDE.md` states that `pnpm db:seed` is the prerequisite for a useful `pnpm dev`. The seed is therefore the input to the only check components get.

Two findings record branches as unseen. One of them, `alarme-screen.md`, attributes its gap to the missing `NTFY_TOPIC`. The alert row is ordinary data; nothing about writing it requires a credential.

## Goals / Non-Goals

**Goals:**

- Every state a screen branches on is reachable by seeding and walking.
- The two "never seen" notes in the findings become "seen" or become defects.
- The seed keeps saying what it produced, in terms a reader can check against a screen.

**Non-Goals:**

- **Asserting on the seed in tests.** It is regenerated, not claimed. Tests that pinned its contents would make every future seed change a test change, for no gain — the view models are already tested directly against constructed data.
- **Fixing screens.** If a newly reachable state renders badly, that is this change's most valuable outcome and it becomes a separate change.
- **Realism.** The seed's job is coverage of states, not plausibility of prices. It already contains an invented tyre history.
- **A second seed profile.** One command, one dataset. A `--minimal` flag would create a second thing to keep current, and the one that is not used daily is the one that rots.

## Decisions

### The new states are added, not substituted

The existing four products keep their shapes; new ones carry the new states.

*Alternative rejected:* switching an existing product to `per_unit`, which is fewer rows. Its seeded price history was written to mean a set price — reinterpreting it per item silently changes what every existing screenshot of that product meant, and the tyre product in particular is the showcase for set pricing.

*Consequence:* the seed gets bigger. Acceptable: it is read by one person against six screens, and the states it is missing are the ones nobody has ever looked at.

### Both alert branches exist at once

The seeded alert keeps its empty comparison; a second alert gains a complete one.

*Alternative rejected:* completing the existing one. That renders the full branch and hides the unknown one — which is the branch that will describe every alert written before those columns existed, and the one whose wording is easiest to get wrong because it has to admit ignorance without looking broken.

*Protects:* the alert screen's rule that a partial record renders as "Preisziel von damals nicht aufgezeichnet". A branch that no longer appears in the seed stops being checked.

### The interrupted run is seeded, not produced

A row with `outcome: "interrupted"` is written directly.

*Alternative rejected:* producing one by killing a worker. That was already attempted for the previous change and is impractical — a keyless run finishes in milliseconds, so the kill window is effectively zero. The finding records that honestly. Seeding the row is the same row by a different route, and it makes the sidebar's state reachable on demand rather than by luck.

### The `alerts_enabled: false` product is an existing one

The paused product does **not** get it; a running one does.

*Reason:* pausing already suppresses alerting completely, so a paused product with alerting off shows nothing new. The state worth seeing is the asymmetric one — actively tracked, deliberately silent — because that is the pair the schema comment exists to explain.

### The finding is corrected, not deleted

`alarme-screen.md` keeps its note that delivery is unverified; only the attribution changes.

*Reason:* two claims were conflated. "No notification has ever been confirmed delivered" is still true and still needs `NTFY_TOPIC`. "The full branch has never been rendered" was never about the credential. Deleting both would lose a true one.

## Risks / Trade-offs

**A newly reachable state renders badly** → the likeliest outcome, and the reason to do this. It stops this change and becomes another. The per-unit branches are the prime candidate: they are the most numerous, the least exercised, and the ones where being wrong is a factor of four.

**The seed grows and the summary with it** → the summary is the index to the walk-through, so it grows on purpose. If it stops being readable, that is a signal the seed is carrying states nobody checks.

**Seeded states drift from real ones** → the seed writes rows the pipeline would write, not shapes invented for a screen. An interrupted run and a completed alert both have exactly the columns their producers set; anything else would be seeding a state the system cannot reach.

## Migration Plan

No schema, no migration. Ordered so a failure is attributable:

1. Per-unit product, then walk every screen that renders a price.
2. Product without a target, then the dashboard and the detail screen.
3. `alerts_enabled: false`, then the detail screen's alert card.
4. The second alert with its full comparison, then `/alarme`.
5. The interrupted run, then the sidebar.
6. Summary, findings, and the coverage exclusion's justification.

Rollback is reverting `seed.ts`; nothing depends on its contents.
