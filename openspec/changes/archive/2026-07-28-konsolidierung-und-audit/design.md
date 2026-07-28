## Context

Five changes, roughly 5,300 lines of TypeScript, 265 tests, no linter. Every change was verified against its own tasks and against the running app, and each one passed. What has never happened is a look at the whole tree.

The survey done for the proposal found the predictable consequences. Two are defects (a hardcoded review reason, ten dependency advisories). Two are structural (dead code, and a view that re-derives state instead of consuming it). The common cause is not carelessness in any single change — it is that no change is positioned to see across its own boundary.

This change is that look, plus the automation that makes the next one unnecessary.

## Goals / Non-Goals

**Goals:**

- One command that answers "is this tree sound".
- The project's conventions enforced by tools rather than by memory, wherever a rule can express them.
- The defects the survey found, fixed.
- Dead code gone, and a policy that keeps it gone.
- Documentation that distinguishes what was checked from what was assumed.
- Coverage measured, and its thin spots named rather than averaged away.

**Non-Goals:**

- New features, new screens, anything needing an API key.
- Rewriting working code for taste. A module is refactored here only where the survey found a concrete problem, not because a different shape would be prettier.
- Chasing a coverage number. The goal is knowing where coverage is thin, not making a percentage look good.
- Retrofitting a strict architecture (ports and adapters, dependency injection everywhere). The current layering is sound; formalising it would be exactly the speculative work this change is meant to prevent.

## Decisions

### The dependency upgrade lands first and alone

`vitest` 2.x carries the critical advisory. It moves before anything else in this change, in its own commit, and the suite must pass unchanged afterwards.

*Why:* the test suite is the instrument being used to prove that nothing else in this change broke anything. Upgrading the instrument at the same time as the code it measures leaves no fixed point — a failure afterwards could be the upgrade or the refactor, and separating them after the fact means bisecting a commit that changed both.

*Cost:* a major version bump may need config changes before anything else can proceed. That is the right time to find out.

### Fix the reason defect by removing the second source of truth

`src/lib/view/detail.ts` currently decides an offer is unresolved by checking `point.bundleCount !== null`, then reports a hardcoded `"absent-marker"` reason. Both halves are the same mistake: the view re-derives what `price-unit-resolution` already decides.

The fix is to store the reason alongside the bundle count, so the view reports what actually happened rather than guessing.

```
  today                              after
  ─────                              ─────
  point.bundleCount === null         point.unresolvedReason
        │                                  │
        ▼                                  ▼
  "absent-marker" (always)           the real reason
```

*Why not just pass the reason through at read time:* the price point is a historical record. Recomputing resolution when the row is read would mean a later rule change silently rewrites the past — the same argument that put `bundle_count` in the table in the first place. The reason belongs next to it.

*Cost:* a migration and a column. Cheap now; awkward once there is history worth preserving.

*Alternative considered:* keep deriving in the view but pass the reason from the pipeline at write time only. Rejected — the pipeline does not exist yet, so there would be no writer, and the column would sit empty while the view kept guessing.

### `describeUnknownReason` takes the union, not a string

Its parameter becomes `UnknownReason` instead of `string`, and the lookup becomes an exhaustive switch.

*Why:* the current signature is what allowed the defect. `describeUnknownReason("absent-marker")` type-checks perfectly because any string is acceptable, and the fallback message hides the mistake. With the union, the compiler rejects a literal that is not a real reason, and a new reason added later fails to compile until it is handled.

*Which invariant this protects:* on doubt, ask. A wrong question in the review queue is worse than a vague one — the user answers what was asked, not what was meant.

### Lint rules only where a rule can actually express the invariant

ESLint enforces unused imports, floating promises, and the server/client import boundary. It does not attempt to enforce "no literal hex in components" or "no raw stored integer in a template".

*Why:* a rule that half-works is worse than a documented convention, because it creates the impression of coverage. Hex literals are legitimate in `globals.css` and in chart series definitions; a naive rule would produce noise and be disabled within a week. The minor-units rule is a type problem, not a syntax one — and the branded `MinorUnits` type already handles it better than a linter could.

*What this means:* the documented conventions in `CLAUDE.md` stay, and the ones that could not be automated are marked as such rather than quietly assumed to be covered.

### Formatting in its own commit, before the fixes

*Why:* a Prettier pass over 5,300 lines touches nearly every file. Any behavioural change in the same commit is invisible. Doing it first also means the subsequent fix commits are readable as diffs.

### Dead code is removed, not deprecated

`OfferPresentation`, `UNIT_UNKNOWN_REASONS`, `getSqlite`, `loadNewestPoint` and the `export { makePriceView }` re-export are deleted.

*Why:* git remembers them. An export kept "in case" is indistinguishable from one still in use, and it makes the module's surface a claim that is not true. `OfferPresentation` is the clearest case: it was written as the offer contract, the detail view then built its own shape, and the type has sat unreferenced ever since — a fossil of an approach that was abandoned mid-change.

*Caveat:* types describing an exported function's own return shape are its contract and stay, even if no other module names them. The survey's crude "unreferenced export" list contains many of those; it is a starting point, not a verdict.

## Risks / Trade-offs

**The vitest upgrade breaks the suite** → 265 tests are the safety net for everything else here, and a major bump can change config, globals or mocking behaviour. Mitigation: it goes first, alone, and nothing else proceeds until the suite passes unchanged. If it cannot be made to pass, the advisory gets recorded as accepted with its actual exposure (a dev-only UI server that this project never starts) rather than forcing a risky migration.

**Adding a linter to an unlinted 5,300-line tree produces a wall of findings** → The temptation is to disable rules until it goes quiet, which produces a config that enforces nothing. Mitigation: start with a small rule set that is actually meaningful, fix everything it reports, and only then consider adding more. A short honest config beats a long disabled one.

**The reformat obscures the audit** → After a tree-wide Prettier pass, `git blame` points at the formatting commit for most lines. Mitigation: isolate the commit and record its hash in the repository so it can be added to a blame-ignore list.

**Fixing the reason defect needs a migration for a table with real data** → `price_points` holds seeded history. Adding a nullable column is safe, but existing rows will have no reason recorded. Mitigation: nullable with an explicit "not recorded" presentation for old rows, rather than backfilling a guess — backfilling would recreate the exact defect being fixed, at a larger scale.

**"Audit" invites unbounded scope** → Every module can be improved. Mitigation: the tasks are drawn from the concrete survey findings, and the non-goals rule out refactoring for taste. A finding not on the list gets recorded for later rather than fixed now.

**Coverage measurement invites number-chasing** → A percentage becomes a target, and tests get written for the easy uncovered lines rather than the risky ones. Mitigation: report per module, name the thin spots, and set no threshold. The output is information, not a gate.

## Migration Plan

One migration: a nullable `unresolved_reason` on `price_points`. Existing rows keep `null` and are presented as "reason not recorded", which is true.

Rollback is the inverse migration plus reverting the code. The formatting commit is independently revertible. The dependency upgrade is revertible via the lockfile.

Nothing here changes stored specifications, and no data is destroyed.

## Open Questions

- **Should the seed script backfill the new reason column?** It regenerates its own data, so it can set the reason honestly for seeded rows. Doing so makes the development database consistent; not doing so keeps a realistic example of pre-migration rows on screen. Leaning toward setting it in the seed and leaving genuinely old rows null.
- **Is `describeUnknownReason` in the right module?** It lives in `price-presentation` but describes a `price-unit-resolution` concept. Moving it would put German user-facing prose into a layer that is otherwise pure logic. Probably stays, but the question should be settled rather than drifting.
- **Should the verification command run in a pre-commit hook?** It would catch problems earlier and would also make every commit slower. Not decided here; the command exists either way.
