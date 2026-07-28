## Context

Three screens read the database; nothing writes to it outside the seed script. This change adds the first real write path.

Two facts from earlier changes shape it:

**The threshold is stored twice.** `products.spec_json` holds the whole specification, and `thresholdAmount` / `thresholdScope` are lifted into columns for querying. The data-persistence spec already requires the specification to be the single source of truth. Editing a threshold is therefore not one write but two that must agree — the first place in this project where that duplication can actually break.

**The server/client boundary is already established.** Server components read; client components receive plain props and import nothing reaching `better-sqlite3`. Mutations must fit that arrangement rather than working around it.

There is also a state question the current UI has been able to ignore. `products.status` conflates two ideas — "should the worker check this?" and "should this notify me?" — because nothing has needed to tell them apart yet. The moment alerting becomes switchable, they separate.

## Goals / Non-Goals

**Goals:**

- Pause, resume, delete, edit threshold, toggle alerting — all from the existing screens.
- Specification and lifted columns updated atomically, never able to disagree.
- Every write validated before storage, so the reader can never encounter something it refuses to load.
- Confirmation before irreversible actions; undo where the action is reversible.
- Filters and sort survive a mutation.

**Non-Goals:**

- Creating a product. The definition chat owns spec authoring.
- Editing attributes, brands, quantity or search queries — same reason. Only the threshold is editable here, because it is the field a user realistically gets wrong first and the one that needs no dialogue to fix.
- Answering review items. That belongs with the review queue.
- Optimistic UI. At local-SQLite latency there is nothing to hide.
- Undo for deletion. See Decisions.

## Decisions

### Server Actions rather than route handlers

Mutations are Server Actions colocated with the screens that call them.

*Why:* the alternative is a set of route handlers plus client-side `fetch` plus manual cache invalidation — three moving parts to move a boolean. Server Actions keep the mutation next to its caller, run in the Node runtime by default (which the native driver requires), and pair with `revalidatePath` so the server re-renders the affected screens without bespoke cache handling.

*Which invariant this protects:* database access confined to the server. A Server Action cannot accidentally end up in a client bundle the way a shared helper can.

*Alternative considered:* REST route handlers. Rejected as ceremony for a single-user local tool, and it would push filter state and refresh logic into the client.

### One transaction for the specification and its lifted columns

Threshold edits write `spec_json` and both threshold columns inside a single transaction.

```
  BEGIN
    read spec_json  ──▶ parseSpec()          (validates what is there)
    amend threshold ──▶ productSpecSchema    (validates what will be)
    write spec_json + thresholdAmount + thresholdScope
  COMMIT
```

*Why:* two separate writes have a window where the spec says 450 € and the column still says 480 €. The worker reads the column, the UI reads the spec, and they quietly disagree — a bug that surfaces as "the alert fired at the wrong price" weeks later. `better-sqlite3` transactions are synchronous, so this costs nothing.

*Which invariant this protects:* the spec is the single source of truth. Duplication is tolerable only while it cannot drift.

### Amend, never reconstruct

A dedicated `amendThreshold(spec, next)` in `src/lib/spec.ts` returns a new spec with only the threshold replaced.

*Why:* the tempting shortcut is to build a spec object from form fields. That silently drops `searchQueries`, `matchRules` and the attribute maps — none of which appear in the form — and the result validates fine because those fields have defaults. The product would keep working and quietly stop matching correctly. Amending from the parsed original makes the omission impossible.

*Alternative considered:* a partial-update helper taking arbitrary paths. Rejected as more surface than needed; one field is editable.

### `status` stays two-valued; alerting becomes its own flag

A new `alerts_enabled` column, defaulting to true. `status` keeps meaning "should the worker check this".

*Why:* overloading `status` with a third value (`active-silent`) would make every existing status query subtly wrong — `status = 'active'` currently means both "check it" and "notify me", and a third value silently changes which one the caller gets. Two independent booleans express two independent decisions.

The suppression rule is deliberately asymmetric: **paused always wins.** A paused product produces no alerts regardless of the flag, because pausing must be a complete brake. The reverse does not hold — alerting off still tracks.

*Cost:* a migration and a column the worker must respect. Cheap now, awkward after the worker exists.

### Deletion is confirmed and not undoable

Confirmation dialog with the product name; no undo.

*Why:* an undo would mean soft deletion — a `deleted_at` column that every query must then remember to filter. That is a permanent tax on all future queries to buy a few seconds of regret. Price history is the irreplaceable part (it was measured over time and cannot be re-collected), which is exactly what makes confirmation the right guard and undo the wrong one.

*Alternative considered:* soft delete with a restore window. Rejected — the cost lands on every future query, forever.

### Pause is immediate with undo; delete is confirmed without

*Why:* confirmation dialogs on reversible actions train people to dismiss dialogs, which is precisely what you do not want when the irreversible one appears. Matching the friction to the consequence keeps the confirmation meaningful.

### Filter state survives because it lives in the URL

Mutations call `revalidatePath`; the search parameters are untouched.

*Why:* this is a free consequence of the earlier decision to keep filters in the URL rather than component state. Worth stating because it is the kind of thing that breaks silently if someone later moves filters into React state.

## Risks / Trade-offs

**Cascading delete is declared but never exercised** → The schema declares `onDelete: "cascade"` and the connection enables `foreign_keys`, but no test has ever deleted a parent row. If either is misconfigured, deletion leaves orphans that surface much later as rows referencing a missing product. Mitigation: a test that deletes a product with all four dependent record types and asserts nothing survives.

**A stored spec that no longer validates blocks its own repair** → `parseSpec` throws on read, so a spec that became invalid cannot be loaded — and therefore cannot be amended through the normal path. The edit screen would fail exactly when it is most needed. Mitigation: the detail screen already renders an inline error rather than crashing; the deeper fix is a repair path, which is out of scope here and worth an open question.

**Scope switch changes what the number means** → Switching total → per-item turns a 480 € target into 480 € *per tyre*, quadrupling it without the number moving. Mitigation: the form shows the resulting comparison basis before submission, and a scenario covers it. This is the same trap as everywhere else in this product, now in a form.

**Server Action errors are easy to swallow** → A thrown error in an action can surface as a silent no-op. Mitigation: actions return an explicit result the caller renders, rather than relying on exceptions reaching a boundary.

**`revalidatePath` is coarse** → It re-renders the whole route. Irrelevant at this data volume, but worth knowing before assuming it is a targeted update.

**Adding a column to a seeded database** → Anyone with an existing `data/app.db` needs the migration applied. Mitigation: the migration is generated and committed as usual; `pnpm db:migrate` is already the documented step.

## Migration Plan

One additive migration: `alerts_enabled` on `products`, defaulting to true, so existing rows keep alerting as they do today.

Rollback is the inverse migration plus reverting the code; no data is destroyed by adding the column. Deleting a product is genuinely irreversible — that is the point of the confirmation, not an oversight in the rollback plan.

## Open Questions

- **Should a spec that fails validation be repairable through the UI?** Today it is unreadable and therefore uneditable. A raw-JSON escape hatch would fix it and would also let a user write something the schema rejects. Deferred until it actually happens — it cannot yet, since nothing but the seed writes specs.
- **Should pausing record when and why?** A paused product gives no hint whether it was paused deliberately last week or during debugging months ago. A timestamp is cheap; a reason needs UI. Revisit when there are enough products for it to matter.
- **Does the worker check `alerts_enabled` or does the alert layer?** Checking early saves work; checking late keeps the decision in one place with the dedup logic. Belongs with the alerting change.
