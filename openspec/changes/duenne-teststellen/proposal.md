## Why

The repository states two different, both false, things about how well it is tested.

`CLAUDE.md` says 88 % statements. `docs/findings/test-coverage.md` says 94,41 %, dated 2026-07-28. `pnpm coverage` today says **85,77 %**. Two numbers that disagree with each other and with reality, and no way for a reader to tell which — if any — was ever true.

That breaks a requirement this project already holds itself to: *"when a documented statement no longer matches the implementation, it is corrected rather than left standing."* It went stale the ordinary way — five screens were added, nothing re-measured, and a bare number carries no hint of its own age.

The measurement itself is also reporting the wrong thing. `src/worker/index.ts` counts as 0 %, and its being untested is a *decision*: it is cron wiring, verified by running it, with everything decidable moved into `runtime.ts` precisely so it could be tested there. `src/db/schema.ts` counts as 65 %, which is a statement about table declarations. Both drag the total, and a total dragged by deliberate exclusions describes the exclusion list rather than the tests.

Underneath that, three modules are genuinely untested:

- **`src/lib/view/definition.ts` — 0 %.** The view model behind product creation: the one path that spends money, and the first thing exercised the moment an API key appears.
- **`src/lib/ui/status.ts` — 0 %.** Status and type badges. Already named as thin on 2026-07-28 and still at zero.
- **`src/lib/llm/client.ts` — 0 %.** `hasApiKey` and `redactKey` are pure and testable; the redaction one guards a secret.

## What Changes

- **The coverage measurement counts what tests are responsible for.** `src/worker/index.ts` and `src/db/schema.ts` join the existing exclusions (`src/components/**`, `src/db/seed.ts`), each with the reason recorded next to it — a module is excluded because something else verifies it, never because its number is inconvenient.
- **The three untested modules get tests**, aimed at what would actually go wrong: a redaction that fails to redact, a badge table that mislabels a paused product, a definition view model that misreports what the chat produced.
- **The number lives in one place, with its date and the command that produced it.** `CLAUDE.md` links to the finding instead of restating a figure — a number in two files disagrees eventually, and the copy without a date is the one that lies.
- **BREAKING for two documentation claims:** the `[verified] 88 %` line in `CLAUDE.md` and the `94,41 %` total in the finding are both wrong and both go.
- **No coverage threshold.** The project rejected one deliberately, and that stands: a target invites tests for the easy uncovered lines rather than the risky ones. What changes is that the *named* thin spots are true.

## Capabilities

### Modified Capabilities

- `engineering-standards`: "Test coverage is measured, not assumed" gains what the measurement must and must not include, and that a reported figure carries its date. "Documented claims are marked verified or assumed" gains the case this change is fixing — a claim that was true when written and silently stopped being true.

## Impact

- `vitest.config.ts` — the coverage exclusion list, with a reason per entry.
- `tests/view/definition.test.ts`, `tests/lib/ui-status.test.ts`, `tests/llm/client.test.ts` — new.
- `docs/findings/test-coverage.md` — re-measured, re-dated, thin spots re-listed against reality.
- `CLAUDE.md` — the stale figure removed, replaced by a pointer.
- No production code changes expected. If a test finds a defect, that is a separate fix and is called one.
- No dependency, no API key, no search quota.
