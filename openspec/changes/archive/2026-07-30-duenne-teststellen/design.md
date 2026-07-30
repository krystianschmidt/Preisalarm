## Context

`pnpm coverage` measures `src/**/*.ts`, excluding `src/components/**` (rendered, verified by the build and by running against the seed) and `src/db/seed.ts` (development data). It reports per file, on purpose, with no threshold — the config says why, and that reasoning is sound and stays.

Two documents restate a total from it. `CLAUDE.md` carries `[verified] 88 %`. `docs/findings/test-coverage.md` carries `94,41 %` and a date. Today's figure is 85,77 %.

Three modules sit at 0 % and are not equivalent:

- `src/worker/index.ts` — cron wiring. Its being untested is a decision the project documents: everything decidable was moved into `runtime.ts` so it *could* be tested, and no fake-timer tests were written because they would mostly assert the fake.
- `src/lib/view/definition.ts`, `src/lib/ui/status.ts`, `src/lib/llm/client.ts` — nothing decided these; no test imports them.

`src/db/schema.ts` reports 65 %, over table declarations.

## Goals / Non-Goals

**Goals:**

- The figure in the repository is true on the day it is written, and carries the date and command that produced it.
- The figure describes what tests are responsible for.
- The three genuinely untested modules are tested where a failure would matter.

**Non-Goals:**

- **A coverage threshold.** Rejected before, and the reasoning holds: a target moves effort to the cheapest uncovered lines. This change makes the *named* gaps accurate; it does not add a gate.
- **Testing components.** They stay excluded. The build catches the boundary errors, and the screens have been walked by hand against the seed.
- **Chasing a number.** If a module is thin and that is the right trade, it gets named, not padded.
- **Fixing defects the new tests find.** If one turns up it is a separate change and gets called a fix, not folded in here as a test.

## Decisions

### Exclusion means "verified another way", never "inconvenient"

`src/worker/index.ts` and `src/db/schema.ts` join the exclusion list, each with its reason inline.

*Alternative rejected:* leaving them in and accepting the lower number as honest. Superficially the more rigorous choice, and it makes the total worse at its job: a figure dragged down by a module nobody intends to unit-test does not distinguish "we have gaps" from "we made decisions", so the reader learns nothing from it moving.

*Alternative also rejected:* writing tests for `index.ts` to lift it. That means fake timers around `node-cron`, which the project already decided would mostly assert the fake. Testing something to improve a number is exactly what having no threshold was meant to prevent.

*The line:* a module may be excluded only when something else verifies it, and the something else is named in the config. `schema.ts` is declarations that every database test exercises at runtime; `index.ts` is wiring verified by running the worker. Neither is a gap.

### The number lives in one place, dated, with its command

`docs/findings/test-coverage.md` holds it. `CLAUDE.md` links there and states no figure.

*Alternative rejected:* updating both. That is what produced two numbers disagreeing by six points. A copy is only as good as the discipline of whoever edits the other one, and the copy without a date is the one that lies convincingly.

*Protects:* "Documented claims are marked verified or assumed." A bare number is a verified claim with no expiry, which is the shape that goes stale silently.

### The tests aim at what would go wrong, not at lines

`redactKey` failing to redact leaks a credential into a stored, rendered failure message. `status.ts` mislabelling means a paused product reads as active. `definition.ts` misreporting means the user agrees to a specification other than the one shown.

*Alternative rejected:* covering each module's lines in the cheapest order. It would raise the figure and leave the same risks, and the figure is not the point.

*Consequence:* some uncovered lines will remain after this change, and the finding will say which and why.

### Nothing in production code changes

*Alternative rejected:* adjusting a module to be easier to test. A test that required production changes to exist would be testing a shape invented for it. If a module resists testing, that is a finding to record rather than a refactor to smuggle in.

## Risks / Trade-offs

**Excluding modules can become a habit** → the config carries a reason per entry and the finding repeats the list, so an exclusion has to be argued in two places. Four entries is small enough to read at a glance; if it grows, the growth is the signal.

**A re-measured figure goes stale again** → it will, and the date is what makes that visible instead of silent. No automation proposed: a threshold is the automation, and it was rejected.

**A new test may fail against current behaviour** → that is the useful outcome, and it stops this change. The defect gets its own change; this one does not quietly fix and re-green.

## Migration Plan

No schema, no runtime change.

1. Extend the exclusion list with reasons; re-run `pnpm coverage` and note the new baseline.
2. Write the three test files, one module at a time, running coverage after each so the effect of each is attributable.
3. Rewrite the finding from the final measurement: date, command, per-module figures, and the remaining thin spots with why each is acceptable.
4. Remove the figure from `CLAUDE.md` and point at the finding.

Rollback is reverting the config; the tests stand on their own.
