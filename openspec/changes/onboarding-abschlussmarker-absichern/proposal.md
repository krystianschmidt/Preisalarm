## Why

The onboarding completion marker decides whether an empty installation is guided or repeatedly sent back through first use, yet its real Next.js cookie adapter is the only newly added production module at 0% coverage. The existing tests prove the pure routing decision and the product-write boundary, but they would still pass if the adapter stopped recognizing `done`, wrote a session-only cookie, exposed it to client code, or scoped it away from `/`.

## What Changes

- Make the already documented completion-marker contract explicit in the behavioral spec: only the owned completion value counts, and the remembered decision is server-readable, site-wide, long-lived, HTTP-only, and same-site.
- Test the actual `next/headers` boundary for absent, unrelated, and completed cookie values and for the complete set of write options.
- Test the skip action as a consequence boundary: completion is written before navigation to the dashboard.
- Keep the existing product-creation tests as the other writer of the same marker and make the two entry points visibly share one adapter.
- Re-run coverage and update the single dated coverage finding so `onboarding-state.ts` is no longer an accidental 0% gap.
- No provider call, credential, schema migration, dependency, or intended runtime behavior change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `onboarding-view`: Make the persistence semantics of the remembered completion decision explicit and directly verifiable at the server cookie boundary.

## Impact

- `src/lib/onboarding-state.ts` — the server-only cookie adapter; production changes only if a small pure decision/descriptor is needed to test the existing contract without weakening the boundary.
- `app/willkommen/actions.ts` — direct test of completion-before-redirect behavior.
- `tests/` — focused adapter and Server Action tests with `next/headers` and navigation mocked; the global no-network guard remains active.
- `docs/findings/test-coverage.md` and `docs/findings/onboarding-screen.md` — current measurement and verification evidence.
- `CLAUDE.md` — only if the verified boundary needs a concise project rule; no coverage number is duplicated there.
