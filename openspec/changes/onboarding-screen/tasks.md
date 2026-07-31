> **No live key and no provider quota are required for this change.** Onboarding reads local presence only. Its example becomes an editable draft and MUST NOT be submitted by navigation, rendering, or tests.
>
> **The mockup is not the security contract.** Its masked credential fields and “gültig” badges are deliberately not to be implemented; the Settings screen's stricter no-value, presence-only rule wins.

## 1. Shared first-run and configuration decisions

- [ ] 1.1 Extract `buildCredentialStatuses(env)` from `loadSettings` so Settings and onboarding consume one presence judgement
- [ ] 1.2 Keep the shared credential output limited to label, variable name, presence, consequence, and maintenance location
- [ ] 1.3 Add tests with realistic sentinel values proving no value, mask, tail, length, or fingerprint enters the shared output
- [ ] 1.4 Add a pure onboarding decision helper covering empty, populated, dismissed, and unreadable product state
- [ ] 1.5 Test that unreadable product state never becomes a first-use decision

## 2. Completion marker and dashboard entry

- [ ] 2.1 Add one server-only helper for reading and writing the long-lived HTTP-only, same-site onboarding completion cookie
- [ ] 2.2 Add a skip Server Action that records completion and redirects to the dashboard
- [ ] 2.3 Make the dashboard route redirect to `/willkommen` only after a successful empty-state database read and only without completion
- [ ] 2.4 Keep the dashboard's existing read error and post-skip empty state intact
- [ ] 2.5 Record onboarding completion only after `createFromSpecAction` has successfully written a product
- [ ] 2.6 Test that a failed validation or failed product write does not record completion
- [ ] 2.7 Test that a successful product created outside onboarding also prevents later re-entry after the last product is deleted

## 3. Zero-cost definition handoff

- [ ] 3.1 Add an allowlisted onboarding start token whose repository-owned value is the Winterreifen example
- [ ] 3.2 Resolve the token on the server in `/produkte/neu` and ignore unknown tokens
- [ ] 3.3 Add `initialDraft` to `DefinitionChat` and initialize only its editable input from it
- [ ] 3.4 Verify that rendering a pre-filled chat leaves transcript, bubbles, and produced spec empty
- [ ] 3.5 Test that no model action runs until the user explicitly submits the draft
- [ ] 3.6 Preserve the existing immediate-send behavior of ordinary suggestion buttons

## 4. The three-step screen

- [ ] 4.1 Add `src/lib/view/onboarding.ts` with safe credential props, model availability, feature copy, and the allowlisted example route
- [ ] 4.2 Add the Node-runtime, request-time `/willkommen` server page inside the existing shell
- [ ] 4.3 Build the narrow `OnboardingStepper` with three-segment progress, “Schritt n von 3”, next, back, and skip on every step
- [ ] 4.4 Implement the welcome step with category specifications, guided definition, and review-instead-of-guessing copy
- [ ] 4.5 Implement the configuration step with presence badges, variable names, consequences, `.env` guidance, and no fields containing credential material
- [ ] 4.6 Add a local status-refresh action that performs no provider request and states when a server restart is needed
- [ ] 4.7 Implement the first-product step with the editable-example handoff only when model configuration is present
- [ ] 4.8 When model configuration is absent, replace the start action with the concrete `.env` consequence and retain skip
- [ ] 4.9 Keep missing search or notification configuration visible without blocking product definition
- [ ] 4.10 Add `/willkommen/loading.tsx` using the existing tokens and eventual narrow-card shape
- [ ] 4.11 Add no sidebar entry and no separate layout; verify the persistent shell and global new-product action remain honest

## 5. Verification and close-out

- [ ] 5.1 Run the onboarding view/helper tests under `tests/setup/no-network.ts`
- [ ] 5.2 Run `pnpm verify`
- [ ] 5.3 Run `pnpm build` to verify the server/client and cookie boundaries
- [ ] 5.4 Against an empty database, walk first redirect, all three steps, back, skip, dashboard refresh, and direct `/willkommen` access
- [ ] 5.5 Against the seed database, verify `/` bypasses onboarding and remains the populated dashboard
- [ ] 5.6 With a synthetic non-secret sentinel configuration, inspect rendered/client data and confirm no value-derived text is delivered
- [ ] 5.7 Verify the Winterreifen example arrives editable and that no request occurs before submit; do not submit it without an explicitly supplied live key
- [ ] 5.8 Create `docs/findings/onboarding-screen.md` recording the mockup departures, completion boundary, and manual walk
- [ ] 5.9 Update `CLAUDE.md` with the first-run route, shared credential-status rule, and zero-cost prefill invariant
- [ ] 5.10 Run `openspec validate onboarding-screen --type change --strict`
