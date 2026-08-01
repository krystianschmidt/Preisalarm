## Context

The products, review and alarms pages initialise their loaded collections to `[]`; the review page uses a complete `EMPTY` object. The runs page uses `null`, but derives “Nichts aufgezeichnet” from that same sentinel. When a database read throws, each page records the error while retaining the sentinel, so JSX renders both an inline failure and statements that only a successful empty query could justify.

Dashboard, settings and product detail already avoid this contradiction: their content is absent when loading failed, and product detail returns a dedicated error branch. The implementation should generalise that distinction without changing database readers, schemas or real empty-state copy.

The affected routes are server components on the Node runtime. Tests must keep the global no-network guard intact, and the application frame must survive a route-data failure.

## Goals / Non-Goals

**Goals:**

- Make `ready` and `error` the only representable outcomes after a synchronous server-side read attempt.
- Ensure counts, empty-state claims, empty-state actions and collection controls render only from `ready` data.
- Keep a clear German inline error and the persistent shell on failure.
- Prove both real emptiness and failed reads independently on all four affected routes.

**Non-Goals:**

- Changing database queries, retrying reads automatically or adding a new persistence layer.
- Replacing Next.js loading files or changing genuine empty-state wording.
- Introducing a global route error boundary; unexpected render defects remain errors rather than being reclassified as database-read failures.
- Sanitising every error in the application or changing provider error handling.

## Decisions

### 1. Represent the read outcome as a discriminated union

Add a small server-safe helper under `src/lib/view/` whose result is either `{ kind: "ready", data: T }` or `{ kind: "error", message: string }`. It executes the supplied synchronous loader and normalises an unknown thrown value to a string in the same way the pages do today.

Each affected page obtains one result and branches on `kind`. No error variant carries a collection, count or empty view model. This protects the existing invariant that displayed claims derive from stored data: TypeScript cannot accidentally treat a failed read as a successful zero-row read.

**Alternative rejected:** keep `let data = []` plus `let error = null` and add `error === null` to every empty-state conditional. That fixes today's lines but preserves four independently writable invalid-state pairs, so the next header, filter or answered list can forget the guard again.

**Alternative rejected:** throw through Next.js to `error.tsx`. The `ui-shell` contract requires an inline error with the application frame still usable, and there is no need to turn an expected data-boundary failure into a route-wide crash state.

### 2. Branch once before rendering data-derived page content

The page header remains present in both variants, but subtitles based on loaded counts use a neutral failure label such as “Daten nicht geladen” in the error variant. The page body renders the inline error and no collection-dependent content. In particular:

- products render no filters, “0 überwacht”, first-product prompt or empty table;
- review renders no “0 offen”, “Alles geprüft” or answered list;
- alarms render no “0 gemeldet” or no-alert history;
- runs render no “Nichts aufgezeichnet” or no-run history.

The `ready` branch keeps all current non-empty and genuinely empty behavior. The change is therefore not a new empty-state design; it is a gate establishing that the query succeeded before any such statement is made.

**Alternative rejected:** leave neutral-looking controls or partial sections visible on error. Their options and counts are derived from the unavailable collection, so they imply a successful read even when they avoid the word “empty”. Removing them makes the error boundary unambiguous and matches the existing product-detail error branch.

### 3. Test rendered failure output, not only the helper

Unit-test the generic outcome helper for success, thrown `Error` and non-`Error` values. Add server-render tests that force the database boundary to throw, invoke each affected page and inspect static markup: the inline error and neutral header must be present, while each page's false zero/empty phrases and controls must be absent. Existing view/database tests continue to establish real empty and populated data.

As a final integration check, build once and start the production server with `DATABASE_URL` pointing to a temporary directory, which SQLite cannot open as a database file. Fetch the four routes and verify the same positive and negative markers. The temporary target contains no secret and the check makes no provider request.

**Alternative rejected:** test only the discriminated-union helper. That proves construction but not that a page refrains from rendering an empty state in the error branch — the actual defect is in composition. A production fetch complements component-level markup tests by exercising the Next.js server boundary and shared shell.

## Risks / Trade-offs

- **[Risk] Raw database messages can contain implementation detail.** → Preserve current message handling in this focused change; error redaction is a separate security decision and the test fixtures use fixed non-secret messages.
- **[Risk] A shared helper makes all failures look structurally alike.** → Keep page-specific header and surrounding copy outside the helper; it captures state, not presentation.
- **[Risk] Server-render tests can become coupled to large page trees.** → Exercise only the error branch, which intentionally contains the stable page header and inline-error primitive, and assert semantic text rather than CSS structure.
- **[Risk] The production failure check could leave a server process running.** → Start it on a dedicated port and always terminate it in a `finally` block, following the existing rendered-page verification pattern.

## Migration Plan

1. Add and test the typed load result.
2. Convert the four pages one at a time, preserving each `ready` branch verbatim where practical.
3. Run focused markup tests, the complete suite, build and the production failure-path fetch.
4. Rollback is a normal code revert; there is no data migration or persisted-state change.

## Open Questions

None. The existing correct pages and the `ui-shell` error-state requirement settle the intended behavior.
