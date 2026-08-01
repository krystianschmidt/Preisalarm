## Context

`src/lib/onboarding-state.ts` is the server-only adapter between the first-run decision and Next.js cookies. It contains two small functions, but their options carry the whole persistence contract: the dashboard must be able to read the marker, every application route must receive it, client JavaScript must not own it, and it must survive ordinary browser restarts. The pure routing helper and product-creation coordinator are tested; the adapter itself is not imported by any test and currently reports 0% coverage.

The marker contains no secret or domain data. Its risk is not disclosure of credential material but silently changing navigation: a missing or wrongly scoped marker forces onboarding again after skip or after the last product is deleted; accepting arbitrary values lets an unrelated or corrupted cookie suppress first use.

## Goals / Non-Goals

**Goals:**

- Prove the actual server adapter recognizes only the owned completion value.
- Prove a write carries the complete persistence and browser-boundary options.
- Prove skip records completion before redirecting.
- Keep both completion entry points on the same adapter and under the global no-network test guard.
- Refresh the one dated coverage finding after the gap is closed.

**Non-Goals:**

- Changing the cookie name, completion value, lifetime, or first-run product decision.
- Moving the marker to SQLite or `localStorage`.
- Testing Next.js itself or asserting a coverage target.
- Adding browser automation, a new test dependency, or any provider-backed check.
- Folding unrelated thin modules from the coverage report into this change.

## Decisions

### 1. Test the server adapter in place with module-boundary mocks

Vitest will mock `next/headers` with an in-memory cookie store and treat the side-effect-only `server-only` import as an empty module. The test imports `src/lib/onboarding-state.ts` itself and exercises both exported functions.

This preserves the load-bearing server/client boundary: the production module remains marked `server-only`, and no cookie logic is exported through a client-safe helper merely to make a percentage move.

*Alternative rejected:* extract the cookie name, value, and options into a new shared module and test only that pure object. Such a test could pass while the real adapter forgot to use the object, called the wrong Next API, or stopped being server-only — exactly the gap being closed.

*Alternative rejected:* boot a Next development server and inspect browser storage. That would turn a deterministic adapter check into a slow integration harness and require browser infrastructure the repository does not otherwise use.

### 2. Assert owned semantics, not incidental implementation lines

Read tests cover no cookie, an unrelated value, and exactly `done`. Write tests assert the name, value, `httpOnly`, `sameSite: "lax"`, `path: "/"`, and the existing long lifetime. These are the decisions that distinguish a remembered, server-owned, application-wide marker from a session or route-local value.

*Alternative rejected:* assert only that `.get` and `.set` were called. That raises coverage while allowing every consequential argument to regress.

*Protects:* the system-state rule that onboarding completion is remembered rather than fabricated. Only the marker value owned by this application counts as evidence.

### 3. Prove completion-before-navigation with a deferred action test

The skip Server Action will be imported with `markOnboardingComplete` and `redirect` mocked. A deferred completion promise proves redirect is not called while persistence is pending; after resolution, redirect must target `/`. The redirect mock may throw the same control-flow shape expected from Next, but the test asserts ordering and destination rather than framework internals.

*Alternative rejected:* refactor the action into a dependency-injected production coordinator solely for one two-line action. `product-create.ts` justifies injection because it coordinates validation and a database write; the skip action does not. Module mocks test the actual wiring without adding an abstraction.

*Protects:* completion follows a consequence. Redirecting first would let the destination render before the decision exists and can return the user immediately to onboarding.

### 4. Keep product creation on its existing coordinator test

`createProductFromSpec` already receives `markOnboardingComplete` as a dependency and tests that validation or write failures do not mark completion while a successful write does. This change will not duplicate those cases at the Next Server Action layer; it will verify that the action imports the shared adapter and retain the coordinator tests as the behavioral proof.

*Alternative rejected:* mock the database, cache invalidation, redirect, and cookie adapter through `app/produkte/neu/actions.ts`. That would mostly reproduce a framework wiring graph already split into a tested coordinator and would obscure the one untested boundary this change targets.

### 5. Re-measure once and record the result in one place

Run the focused tests first, then `pnpm coverage`, `pnpm verify`, and the strict OpenSpec validator. Update `docs/findings/test-coverage.md` with the 2026-08-01 measurement and adjust `docs/findings/onboarding-screen.md` with the direct-boundary evidence. `CLAUDE.md` may point at that evidence but must not gain a second coverage number.

*Alternative rejected:* add a coverage threshold for the file or repository. The engineering standard deliberately treats coverage as evidence, not a target; the named risk and its tests are the reason for this work.

## Risks / Trade-offs

- **[Mocks can drift from Next's cookie API]** → Keep the fake to the documented `get`/`set` surface and continue relying on `pnpm build` for framework compatibility.
- **[A ten-year value makes the test look over-specific]** → Assert it because long-lived persistence is an existing product decision; name the duration constant so a deliberate policy change changes code, test, and documentation together.
- **[Action tests can be brittle around redirect throwing]** → Assert only that redirect waits for persistence and receives `/`; do not snapshot Next's error representation.
- **[Coverage moves for unrelated files as the repository evolves]** → Record date and command, retain per-file thin spots, and make no claim that the total is permanent.

## Migration Plan

1. Add focused adapter tests without changing production code.
2. Add the deferred skip-action test and confirm the existing product-creation boundary tests still pass.
3. Make only the smallest production refactor if the direct adapter cannot be tested without weakening `server-only`.
4. Run coverage, verification, and strict OpenSpec validation; update findings from the observed result.

Rollback removes the tests and documentation updates. No stored marker or database data requires migration, and existing cookies remain valid.

## Open Questions

None. The cookie strategy and its semantics were decided by `onboarding-screen`; this change verifies rather than redesigns them.
