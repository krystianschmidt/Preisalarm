## Why

Components are excluded from coverage measurement, and the stated reason is that `pnpm build` and **a walk through the screens against the seed database** cover them instead. That justification is only as strong as the seed, and the seed produces the easy half of the system.

Five states it never creates, each of which a screen was deliberately built to handle:

- **A `per_unit` price target.** All four seeded products use `total`. Per-unit versus per-set is *the* domain trap this project names in its invariants — a set of four tyres and one tyre differ by a factor of four — and every surface that renders a price has a branch for it. None of those branches has ever been on screen.
- **A product tracked without a target.** Documented as legitimate: tracked, never alerting. The dashboard now qualifies its saving figure precisely because such a product is omitted from it, and the detail screen has a branch for showing no target. Neither has been seen.
- **`alerts_enabled: false`.** The asymmetric suppression the schema exists to express — `status` answers "should the worker check this", `alerts_enabled` answers "should it notify me". Only the first is ever exercised.
- **An interrupted run.** The sidebar has a distinct state for it, in the worst tone, because a worker cut short every night is the failure the run record exists to surface.
- **An alert carrying its recorded comparison.** The seeded alert deliberately has none, to show the unknown-target branch. The consequence is that the *complete* branch — amount, target, delta, unit — has never been rendered.

That last one carries a claim worth correcting. `docs/findings/alarme-screen.md` says the full branch "has not yet been seen with real data, because that needs a run that actually alerts" — and attributes it to the missing `NTFY_TOPIC`. **That is wrong.** Sending a notification needs a credential; writing an `alerts` row with four columns does not. A finding is blaming a blocked credential for something a seed row would fix, which is exactly the kind of statement this project requires to be corrected rather than left standing.

## What Changes

- **The seed produces each of the five states**, alongside what it already produces. The existing products keep their shapes — the walk-through's current value is not traded away for the new one.
- **A per-unit product is added**, because no existing one can change scope without changing what its seeded price history means.
- **The seeded alert keeps its empty comparison** and a second alert gains a complete one. Both branches on screen at once is the point; replacing one with the other would move the gap rather than close it.
- **An interrupted run is written** next to the completed one, so the sidebar's worst-tone state is reachable without killing a process.
- **The seed says what it produced**, extending the summary it already prints — a seed whose output nobody can read against the screens is the same problem one level down.
- **`docs/findings/alarme-screen.md` is corrected**: the full alert branch is blocked by the seed, not by a credential. Delivery remains blocked by the credential, and that part stands.
- **Not in scope:** changing any screen. If a state renders badly, that is a defect this change finds and hands to its own change — the rule established two changes ago.

## Capabilities

### Modified Capabilities

- `engineering-standards`: the coverage requirement lets a module be excluded where something else verifies it. Where that something else is a walk against seeded data, the seed MUST actually produce the states being claimed as verified — otherwise the exclusion is justified by a check that does not happen.

## Impact

- `src/db/seed.ts` — a fifth product with a per-unit target, a sixth without any target, one existing product switched to `alerts_enabled: false`, a second alert row with all four comparison columns, one interrupted run. Plus the printed summary.
- `docs/findings/alarme-screen.md` — the incorrect attribution to `NTFY_TOPIC`.
- `docs/findings/test-coverage.md` — the exclusion table's justification for `src/components/**` should say what the walk actually covers.
- `tests/db/` — the seed is regenerated rather than asserted on, and that stays. If a state proves hard to express, that is a finding, not a reason to add seed assertions.
- No schema change, no dependency, no API key, no search quota.
