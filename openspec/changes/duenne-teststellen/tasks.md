> **Measured before starting, 2026-07-30:** 85,77 % statements / 81,39 % branches. `CLAUDE.md` claims 88 %, the finding claims 94,41 %. Both go.
>
> **The one thing that must not be got wrong** is what this change is for. It is not a number. If a new test fails against current behaviour, that is the useful outcome — it stops here and the defect gets its own change. Do not fix and re-green in the same breath, and do not write a test because a line was uncovered.
>
> **Run `pnpm coverage` after each step**, so each step's effect is attributable rather than one number at the end.

## 1. Measure what tests are responsible for

- [ ] 1.1 Exclude `src/worker/index.ts` — cron wiring, verified by running the worker; everything decidable already lives in `runtime.ts`
- [ ] 1.2 Exclude `src/db/schema.ts` — table declarations, exercised at runtime by every database test
- [ ] 1.3 A reason inline per exclusion, next to the existing two — an exclusion has to be arguable, not just present
- [ ] 1.4 Do **not** add a threshold; the config's reasoning against one stands and stays in place
- [ ] 1.5 Re-run `pnpm coverage` and note the new baseline before writing any test

## 2. `src/lib/llm/client.ts` — 0 %

- [ ] 2.1 Test `redactKey` against a message containing the key: a failure here leaks a credential into a stored, rendered failure message
- [ ] 2.2 Test that it leaves a message alone when no key is configured
- [ ] 2.3 Test `hasApiKey` on absent, empty and whitespace values — the same edge `isConfigured` already guards elsewhere
- [ ] 2.4 Leave `createLlmDeps` untested if it only constructs the SDK; record that rather than mocking a constructor to reach a line

## 3. `src/lib/ui/status.ts` — 0 %

- [ ] 3.1 Test that every status token maps to a label and a class, with no gaps
- [ ] 3.2 Test that a paused product does not read as active — the failure that would only be caught by a person looking at the screen
- [ ] 3.3 Test the type badges the same way
- [ ] 3.4 Derive the cases from the token type rather than listing them, so a new token fails the test instead of slipping past

## 4. `src/lib/view/definition.ts` — 0 %

- [ ] 4.1 Test the open panel: every field present and marked open, because "open" and "empty" are different claims
- [ ] 4.2 Test that a delivered specification fills the panel with what it actually contains
- [ ] 4.3 Test a specification without a threshold — tracked, never alerting — reads as such rather than as a missing value
- [ ] 4.4 Test attribute labels, including a key with no German label falling back to the key itself
- [ ] 4.5 This is the view model behind the one path that spends money; aim at what the user would be agreeing to, not at lines

## 5. Tell the truth about it

- [ ] 5.1 `pnpm coverage` once more; this is the figure that gets written down
- [ ] 5.2 Rewrite `docs/findings/test-coverage.md`: date, the command, per-module figures, and the remaining thin spots each with why it is acceptable
- [ ] 5.3 List the exclusions in the finding too, with their justification — arguable in two places
- [ ] 5.4 Remove the `[verified] 88 %` line from `CLAUDE.md` and point at the finding instead of restating a number
- [ ] 5.5 Check no other document restates a coverage figure
- [ ] 5.6 `pnpm verify`
- [ ] 5.7 `openspec validate duenne-teststellen --type change --strict`
