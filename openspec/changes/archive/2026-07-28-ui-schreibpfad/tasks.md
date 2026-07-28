> **No API keys and no SerpApi quota are required for any task in this change.** Everything is implementable and verifiable offline against seeded data.

## 1. Schema: alerting as its own flag

- [x] 1.1 Add `alerts_enabled` to `products`, boolean-typed, defaulting to true so existing rows keep alerting as they do today
- [x] 1.2 Generate and commit the migration
- [x] 1.3 Test that applying the migration to an already-seeded database leaves existing products with alerting enabled
- [x] 1.4 Extend the seed script so the example products carry the new field explicitly

## 2. Spec amendment helper

- [x] 2.1 Add `amendThreshold(spec, next)` to `src/lib/spec.ts`, returning a new spec with only the threshold replaced — accepting a threshold object or `null` to remove it
- [x] 2.2 Validate the amended result before returning it, so an invalid amendment never reaches a caller
- [x] 2.3 Test that amending preserves `searchQueries`, `matchRules`, both attribute maps, `brandAllowlist`, `quantity` and `condition` byte-for-byte
- [x] 2.4 Test that removing the threshold yields a valid spec with no threshold
- [x] 2.5 Test that a zero, negative or non-numeric amount is rejected with the field named

## 3. Mutation layer

- [x] 3.1 Add `src/db/mutations.ts` with `setStatus`, `setAlertsEnabled`, `updateThreshold` and `deleteProduct`
- [x] 3.2 Implement `updateThreshold` inside a single transaction: read and parse the stored spec, amend it, then write `spec_json` and both lifted threshold columns together
- [x] 3.3 Ensure a failure at any point in that transaction leaves both the specification and the columns unchanged
- [x] 3.4 Implement `deleteProduct` relying on the declared cascade, and confirm `foreign_keys` is actually on for the connection performing the delete
- [x] 3.5 Return an explicit result from every mutation rather than signalling only through exceptions
- [x] 3.6 Test pausing and resuming: status changes, price history and matches unchanged, other products untouched
- [x] 3.7 Test that deleting a product with price points, matches, review items **and** alerts leaves no record referencing it — this is the first time the declared cascade is actually exercised
- [x] 3.8 Test that deleting one product leaves other products and their price points intact
- [x] 3.9 Test that changing the amount updates both the specification and the lifted column
- [x] 3.10 Test that changing the scope updates both, and that the stored amount is not silently rescaled
- [x] 3.11 Test that removing the threshold clears both representations and the product stays tracked
- [x] 3.12 Test that a rejected amendment writes nothing at all
- [x] 3.13 Test that any completed write can be read back through `parseSpec`

## 4. Server Actions

- [x] 4.1 Add `app/produkte/actions.ts` marked as server-only, exposing pause/resume, toggle alerting, update threshold and delete
- [x] 4.2 Validate and coerce every incoming value at the action boundary — an action receives untrusted input like any other entry point
- [x] 4.3 Call `revalidatePath` for the affected routes after each mutation
- [x] 4.4 Have delete redirect to the product list, since the detail route it was called from no longer exists
- [x] 4.5 Return a field-level error result on rejection instead of throwing, so the caller can render it
- [x] 4.6 Confirm actions run in the Node runtime and that no client module imports them transitively

## 5. Shared interaction components

- [x] 5.1 Add a confirmation dialog component naming the object being destroyed and requiring an explicit confirm
- [x] 5.2 Add a toast component with an optional undo action, auto-dismissing after a few seconds
- [x] 5.3 Ensure both are client components receiving only serializable props

## 6. Watchlist row actions

- [x] 6.1 Add a row actions menu offering edit (opens the detail screen), pause or resume as appropriate, and delete
- [x] 6.2 Stop the menu trigger from also activating the row's navigation
- [x] 6.3 Close any previously open menu when another opens
- [x] 6.4 Wire pause/resume to fire immediately with an undo toast — no confirmation, because it is reversible
- [x] 6.5 Wire delete through the confirmation dialog, without undo
- [x] 6.6 Verify the row's status badge and muted treatment update after a pause, without a manual reload
- [x] 6.7 Verify a deleted product's row disappears
- [x] 6.8 Verify an active status filter, search term and sort order all survive a mutation

## 7. Detail screen editing

- [x] 7.1 Replace the read-only alert card with an editable one: threshold amount, scope, and an alerting on/off switch
- [x] 7.2 Show the resulting comparison basis before submission, so switching total → per item does not quadruple the target invisibly
- [x] 7.3 Render a field-level error from a rejected submission and leave the stored value unchanged
- [x] 7.4 Add pause/resume to the header, showing only the action that applies to the current state
- [x] 7.5 Add delete to the header, behind the confirmation dialog, navigating to the list afterwards
- [x] 7.6 Update `src/lib/view/detail.ts` so the alert configuration is no longer reported as read-only
- [x] 7.7 Verify the status badge and paused banner update after a pause without a manual reload
- [x] 7.8 Verify that disabling alerting leaves the product active and still recording

## 8. Verification

- [x] 8.1 Confirm no client component imports a module reaching `better-sqlite3`
- [x] 8.2 Confirm `pnpm build` succeeds — boundary violations surface there rather than in dev
- [x] 8.3 Exercise the full loop against the seeded database: pause, resume, change target, switch scope, disable alerting, delete
- [x] 8.4 After a delete, query the database directly and confirm no orphaned price point, match, review item or alert remains
- [x] 8.5 Confirm `pnpm test` and `pnpm typecheck` pass with no live network access

## 9. Close out

- [x] 9.1 Update `CLAUDE.md`: the write path exists, mutations are Server Actions, threshold edits are transactional, and `alerts_enabled` is separate from `status`
- [x] 9.2 Record in `openspec/specs/product-detail-view/spec.md` context that the alert card is no longer read-only — the previous change's requirement is superseded by this one's delta — **left to `/opsx:sync`: main specs are written by the sync step, not edited by hand during apply. The MODIFIED block in this change's delta carries the supersession**
- [x] 9.3 Run `openspec validate ui-schreibpfad --type change --strict` and resolve any findings
