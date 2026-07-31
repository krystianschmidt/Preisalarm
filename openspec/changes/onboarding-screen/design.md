## Context

The UI handoff contains a three-step onboarding screen, but its second step predates the project's security and truthfulness rules: it accepts credentials in browser fields, renders masked fragments, and labels them “gültig”. The implemented Settings screen has since established the opposite contract. It reports only whether a non-blank value is present, never sends a value or derived fragment to the browser, never writes `.env`, and never spends quota to test a provider.

Today `/` reads the database and renders an actionable empty state. `/produkte/neu` reads model availability on the server and renders the existing `DefinitionChat`; clicking a suggestion sends immediately. There is no durable first-run decision, and opening the empty dashboard gives no ordered explanation of the three credentials or their distinct consequences.

This change crosses routing, server-rendered configuration data, a small client stepper, and the definition chat handoff. It must preserve the server/client boundary around credentials, the no-network test invariant, and the rule that a control is either absent or works.

## Goals / Non-Goals

**Goals:**

- Give a truly unused installation one deliberate, skippable first-run path.
- Reuse one credential-presence judgement without sending credential material to the client.
- Explain what remains inoperative before “nothing happened” becomes the first experience.
- Lead to the existing definition chat with editable example text and zero automatic model calls.
- Remember skip/completion without adding a product-domain table or making deletion mean first use.

**Non-Goals:**

- Editing `.env`, testing provider credentials, or claiming that a configured value is valid.
- Adding a second product creation implementation or a manual product-spec form.
- Running the worker, a search, a model turn, or a test notification from onboarding.
- Adding onboarding to the persistent sidebar; it is a first-run path, not a main product surface.
- Replacing the dashboard's existing empty state after onboarding has been skipped or completed.

## Decisions

### 1. Remember completion in a server-readable HTTP-only cookie

Use a long-lived, same-site, HTTP-only cookie such as `preisalarm_onboarding=done`. Set it only when the user skips through a Server Action or when `createFromSpecAction` successfully writes a product. The value is a non-secret UI decision; it carries no configuration or product data.

This avoids a schema migration and a singleton “application settings” row for one browser-facing preference. A SQLite marker was rejected because it would turn a local presentation decision into shared domain state and add migration/seed/reset semantics with no corresponding product need. `localStorage` was rejected because the server could not make the initial routing decision from it, producing a dashboard flash and requiring a client-only redirect.

The product-exists check remains a second independent reason not to redirect. If browser storage is cleared while products exist, onboarding still stays out of the way. The cookie is also written after any successful product creation, not only the onboarding handoff, so deleting the last product later does not masquerade as first use.

### 2. Decide first use in the dashboard server route, after a successful read

Keep `/` as the entry point. After `loadDashboard` succeeds, redirect to `/willkommen` only when `view.isEmpty` and the completion cookie is absent. If opening or querying SQLite fails, render the dashboard's existing error state.

Middleware was rejected because it cannot safely open the native SQLite driver and cannot know whether products exist. Redirecting before the read was rejected because “database unreadable” would then be rendered as “new installation”, hiding the exact failure the screen needs to report. This protects the invariant that system state is never fabricated.

The explicit `/willkommen` route remains reachable after completion for inspection, but receives no sidebar entry and never forces itself over a populated dashboard.

### 3. Keep step position ephemeral; persist only the consequence

Render the route as a server page containing a small client `OnboardingStepper`. The current step lives in component state. Back and next alter only that state; skip submits a Server Action that writes the cookie and redirects to `/`. A reload returning to step one is acceptable because no work or provider interaction has occurred.

Persisting every step was rejected because the step number has no consequence outside the current visit and would require more mutation paths than the state is worth. Marking completion when step three is merely viewed was rejected because it would turn an abandoned or failed product definition into a completed onboarding claim.

### 4. Extract credential statuses, not the whole Settings view

Extract a pure `buildCredentialStatuses(env)` function from `src/lib/view/settings.ts`; `loadSettings` and a new onboarding view model both call it. The returned shape remains `label`, variable name, boolean presence, consequence, and maintenance location. It never contains credential values.

Copying the three checks into onboarding was rejected because blank and whitespace handling would immediately have two implementations. Passing `loadSettings` wholesale was rejected because onboarding does not need database consumption totals or operational values, and broader props make accidental disclosure and coupling easier. This preserves the single-judgement security rule already carried by Settings and worker startup.

The “status erneut lesen” action is an ordinary refresh. It performs no provider call and does not imply that a present value works. Because Next reads environment configuration at process startup, the copy must state when a server restart is required rather than promising hot reload in production.

### 5. Use a symbolic prefill and never auto-submit it

The final-step action navigates to `/produkte/neu?start=winterreifen`. The server route maps the known token to a repository-owned German example and passes it to `DefinitionChat` as `initialDraft`. The chat initializes its input with that string and does not call `sendDefinitionMessage` until the existing form is submitted.

Reusing the existing suggestion button was rejected because it sends immediately, spending model quota before the user can inspect the example. Putting arbitrary prompt text directly in the query string was rejected because a small allowlisted token is sufficient, keeps URLs stable, and prevents the route from becoming an accidental echo channel for unbounded text. Starting a separate onboarding chat was rejected because it would duplicate the validation and server-action boundary around the spec.

When `ANTHROPIC_API_KEY` is absent, the start action is absent and explanatory copy points to `.env`. Search and notification absence remain warnings rather than blockers because they affect later execution, not whether a valid product specification can be created.

### 6. Keep onboarding inside the existing shell

Use the current `AppShell`, tokens, `PageHeader`, and a narrow centered card matching the handoff. Add `app/willkommen/loading.tsx` even though the page reads little, so the route obeys the application's loading-state convention. No special layout or sidebar entry is introduced.

A full-screen shell exception was rejected because the persistent frame is already a main spec invariant and the handoff's prototype renders onboarding within that frame. A modal was rejected because first-run routing, browser back behavior, and direct inspection are clearer as a route.

## Risks / Trade-offs

- **[Cookie is browser-local rather than database-global]** → This matches a local single-user UI preference; the independent product-exists check prevents re-onboarding on another browser once data exists. Successful creation writes the marker so later deletion does not restart the flow in the same browser.
- **[Environment changes may require a server restart]** → State this on the configuration step and make refresh re-read only what the running server can actually observe.
- **[Top-bar “Neues Produkt” can bypass the stepper]** → Keep it: the persistent action already works and lands on an honest unavailable state when the model key is missing. Onboarding guides rather than traps.
- **[Component behavior is excluded from unit coverage]** → Put routing and status decisions in pure view helpers, cover them with Vitest under the global network block, run `pnpm build`, and walk the route against empty and seeded databases.
- **[The symbolic example could drift from available matcher keys]** → Source it alongside `STARTING_SUGGESTIONS` and test that the token resolves to a non-empty draft; the model guard remains the final authority over any produced spec.

## Migration Plan

1. Add the view helper, cookie helper/Server Action, onboarding route, stepper, and loading state.
2. Add the symbolic initial-draft mapping to the existing definition route and component.
3. Add dashboard redirection only after the existing empty-state read succeeds.
4. Mark successful product creation as completion and verify existing creation behavior remains unchanged.
5. Seeded installations continue directly to the dashboard. Empty installations enter onboarding once; no database migration or backfill is required.

Rollback removes the route and redirect. Existing completion cookies become inert and can be left in place safely because they contain no secret or domain data.

## Open Questions

None. The mockup's credential fields and validity badges are intentionally superseded by the security and truthfulness requirements already established in the main specs.
