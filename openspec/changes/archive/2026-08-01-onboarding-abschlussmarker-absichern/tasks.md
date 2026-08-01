> **Baseline measured 2026-08-01 with `pnpm coverage`:** 729 tests pass; `src/lib/onboarding-state.ts` is the only production module at 0% statements and functions. The repository total is 94.83% statements / 88.03% branches / 94.07% functions.
>
> **No live key, provider request, search quota, notification, or database migration is required.** Every test remains under `tests/setup/no-network.ts`.
>
> **The point is the real boundary, not the percentage.** Do not satisfy this change by excluding the file, exporting cookie internals to client-safe code, or testing a copied options object while leaving the Next adapter unexercised.

## 1. Exercise the server cookie adapter

- [x] 1.1 Add `tests/lib/onboarding-state.test.ts` with hoisted Vitest mocks for the side-effect-only `server-only` import and `next/headers`
- [x] 1.2 Give each test a fresh in-memory cookie store so reads and writes cannot leak between cases
- [x] 1.3 Test that an absent marker returns `false`
- [x] 1.4 Test that empty, malformed, and unrelated marker values return `false`
- [x] 1.5 Test that exactly `preisalarm_onboarding=done` returns `true`
- [x] 1.6 Test that marking completion writes the owned name and value with `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, and the existing ten-year `maxAge`
- [x] 1.7 Keep `src/lib/onboarding-state.ts` marked `server-only`; do not expose its constants or options through client-reachable code to make testing easier

## 2. Verify both consequence boundaries

- [x] 2.1 Add `tests/app/onboarding-actions.test.ts` against the actual `skipOnboardingAction` with mocked completion and navigation modules
- [x] 2.2 Use a deferred completion promise to prove redirect is not called while persistence is pending
- [x] 2.3 After persistence resolves, prove the action redirects to `/` and does not swallow Next's redirect control flow
- [x] 2.4 Re-run the existing product-creation tests proving validation and write failures do not mark completion and a successful write does
- [x] 2.5 Verify `app/willkommen/actions.ts` and `app/produkte/neu/actions.ts` both import the same `markOnboardingComplete` adapter rather than carrying separate cookie logic
- [x] 2.6 Run the focused onboarding tests and confirm the global network prohibition remains active

## 3. Record evidence and close out

- [x] 3.1 Run `pnpm coverage` and update `docs/findings/test-coverage.md` with the 2026-08-01 result, command, and current named thin spots
- [x] 3.2 Update `docs/findings/onboarding-screen.md` with the direct cookie-boundary and completion-before-redirect verification
- [x] 3.3 Update `CLAUDE.md` only if a concise verified boundary rule adds information; do not duplicate the measured coverage figure — the existing completion rule already contains the verified contract, so no duplicate was added
- [x] 3.4 Run `pnpm verify`
- [x] 3.5 Run `pnpm build` to retain the real Next.js server/client boundary check
- [x] 3.6 Run `openspec validate onboarding-abschlussmarker-absichern --type change --strict`
