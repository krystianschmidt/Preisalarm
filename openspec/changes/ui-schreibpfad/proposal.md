## Why

The three screens render the database and cannot touch it. A product can be seen but not paused, a wrong price target can be read but not corrected, and a product created by mistake stays forever. The tool is currently a viewer of its own seed data.

The concrete failure this change prevents is quieter than a crash: **a wrong specification silently keeps producing wrong results.** The whole product rests on the spec being right — search queries, matching, alerting and every displayed price derive from it. Today the only way to fix a mistaken target or a bad quantity is to edit `spec_json` by hand in a database browser, which is exactly the path that produces a stored spec no longer matching its own lifted columns. Once the definition chat exists it will *create* specs; without an edit path, every imperfect first attempt becomes permanent.

There is a second reason to build this before the pipeline rather than after. Pausing is the only brake the system will have. A worker that searches daily, spends metered SerpApi quota and pushes alerts needs a way to stop one product without stopping everything — and that switch has to exist before the thing it stops does.

## What Changes

- Add mutation support to the existing screens via Server Actions — no separate API layer, since the app and the mutations share a process.
- **Pause and resume** a product from the watchlist row menu and from the detail screen.
- **Delete** a product, behind a confirmation, removing its price history, matches, review items and alerts with it.
- **Edit the price target**: amount and scope (per item / per set). Because the threshold lives in the spec *and* in lifted columns, both are written in one transaction and can never disagree.
- **Toggle alerting** for a product independently of its tracking status, so a product can keep collecting history without pushing notifications.
- Add a confirmation dialog for destructive actions and a toast for completed ones, with undo where an action is reversible.
- Every write validates against the Zod spec before it reaches storage, and rejects with a field-level message rather than writing a partially valid spec.
- Introduce the client/server split that mutations require: interactive controls are client components, the actions themselves execute on the server.

Not in scope: creating a product (that is the definition chat's job), editing attributes, brands or search queries (same reason — the chat owns spec authoring), answering review items, and anything touching the worker.

## Capabilities

### New Capabilities

- `product-mutation`: Changing a tracked product after it exists. Covers pausing and resuming, deleting with its dependent records, editing the price threshold, toggling alerting, the validation every write passes through, and the guarantee that the stored specification and its lifted columns never disagree.

### Modified Capabilities

- `product-list-view`: The watchlist row gains an actions menu, and the screen must reflect a mutation without a manual reload. Adds requirements; no existing requirement changes meaning.
- `product-detail-view`: The alert configuration stops being read-only and becomes editable, and the header gains pause/delete actions. This **contradicts an existing requirement** — `Alert configuration display` currently mandates that no interactive controls appear — so that requirement is modified rather than merely extended.

## Impact

- **New code**: Server Actions under `app/produkte/actions.ts`, mutation helpers in `src/db/mutations.ts`, confirmation dialog and toast components, and the row action menu.
- **Existing code**: `src/lib/view/detail.ts` stops reporting the alert card as read-only; the products table and detail screen gain interactive controls. `src/lib/spec.ts` gains a narrow "amend threshold" helper so a partial edit cannot drop the rest of the spec.
- **Data**: the first writes outside the seed script. Deleting a product must not leave orphaned price points, matches, review items or alerts — the schema already declares cascading deletes, and this change is what actually exercises them.
- **Boundary**: mutations run on the server; the controls that trigger them are client components receiving a product id and nothing else. `revalidatePath` refreshes the affected screens.
- **No API keys and no SerpApi quota required.** Fully implementable and verifiable offline.
