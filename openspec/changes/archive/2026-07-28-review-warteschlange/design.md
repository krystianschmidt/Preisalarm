## Context

The pipeline writes `review_items`; nothing reads them but a KPI counter. Resolving one requires three things the codebase does not have: a screen, a mutation, and somewhere to keep the decision so the next run honours it.

What already exists is more than it first appears:

- **`matches`** carries `(product_id, url)` as a unique index plus `decision: accepted | rejected`, and `upsertMatch` sets the decision on insert only, refreshing `last_seen` on conflict. Its comment states the purpose exactly: *"a previously rejected offer must stay rejected, or a daily run re-reviews it forever."* Nothing in the codebase has ever written `rejected` — the pipeline discards rejected offers without recording them. The mechanism for suppression was built, documented, and left unused.
- **`matchRules.mustInclude` / `mustMatchBrand`** are enforced by the first rule in `classifyOffer`. The learning path needs no new filter logic, only a way to write into the spec.
- **`amendThreshold`** establishes the amend-never-reconstruct pattern, and `updateThreshold` establishes the transactional write across `spec_json` and the lifted columns.
- **`describeClassification`** already turns a structured reason into a German question.

Three constraints shape everything below. Uncertain offers deliberately write **no price point**, so the measurement exists only in the review item until an answer rescues it. The review reason is currently persisted **as prose only**, so "is this the same question as before" cannot be asked. And the queue is fed by the deterministic filter alone — the LLM verification step that would sit between them needs `ANTHROPIC_API_KEY` and is not part of this change.

## Goals / Non-Goals

**Goals:**

- A user can answer every question the pipeline raises, and answering causes something.
- A confirmed offer's price enters the history — the measurement is not lost to having been ambiguous.
- An answer is final: the same question does not return on the next run.
- An answer can be generalised into a matching rule, so the class of question stops recurring.
- A question that is really about an under-specified product is presented as that, once per product.
- An answer can be taken back completely.

**Non-Goals:**

- **LLM verification of uncertain offers.** The designed flow is filter → model → user; this change builds the user end. The model step arrives with the definition chat.
- **Keyboard shortcuts** (J/K/A/X in the mockup). Listed as optional there; they add a second interaction path to test before the first one has ever been used.
- **Editing a product's full specification.** The `not-discriminating` case routes to product editing, which today means the existing threshold editor. Making a spec fully editable is the definition chat's job.
- **Bulk answering.** Deciding many offers at once is exactly where people click through without reading, and the queue's entire premise is that a human looked.

## Decisions

### Suppression rides on `matches`, not on a new table

A rejected review answer writes `matches` with `decision: "rejected"`; a confirmation writes `decision: "accepted"`. The pipeline consults `matches` for the offer's URL **before** classifying and skips an offer already decided.

*Alternative rejected:* a `suppressed_offers` table, or a flag on `review_items` that the pipeline joins against. Both add a second place where "has this offer been decided" is answered, and the two would eventually disagree — `matches` already holds that answer, is uniquely indexed on exactly `(product_id, url)`, and its existing conflict behaviour already preserves a decision across re-sightings. Building a parallel mechanism next to a documented, unused one is how a codebase acquires two half-truths.

*Protects:* "On doubt, ask — never decide silently." The suppression is what makes asking survivable; without it the queue punishes the user for answering.

### A decision is about the offer, not about the reason

Confirming or rejecting settles that offer permanently. The stored reason is **not** consulted to decide whether an accept/reject still applies.

*Alternative rejected:* re-asking when the same offer turns uncertain for a *different* reason. It sounds more careful and is worse: a user who said "this is not my product" has answered every future question about it, and re-asking would look like the system ignored them. The reason is kept for the `not-discriminating` grouping and for diagnostics — not as a key into accept/reject.

### The confirmed bundle count is stored on the match

`matches` gains a nullable `bundle_count`. When a user confirms an offer whose unit was unknown and supplies the count, it is written there, and later runs reuse it for that URL.

*Alternative rejected:* deriving it from the most recent price point for that URL. That works until someone deletes or backfills price history, at which point future measurements silently change their unit because of a row nobody connected to this. A price point is a measurement; it should not double as configuration.

*Protects:* per-unit vs. per-set. This is the trap the concept names, and an offer whose unit is decided once must keep that unit.

### `review_items` gains a structured reason and a decision

New columns: `reason_rule` (the discriminant of `UncertainReason`), `reason_detail` (its payload, serialized), `decision` (`confirmed | rejected | spec-amended`, null while open), `decided_at`.

The existing `question` column stays — it is the German prose, and regenerating it at read time would couple the screen to the filter's current wording rather than showing what was actually asked.

*Alternative rejected:* keeping only `question` and parsing it. Parsing prose to recover a value that was structured moments earlier is the exact defect the audit already found and fixed once in `detail.ts`, where a hardcoded reason string stood in for the real one and no test noticed.

### `not-discriminating` is grouped per product and is not answerable per offer

Items whose reason is `not-discriminating` are collapsed into one entry per product: *"Dieses Produkt ist zu unscharf definiert — N Angebote konnten nicht beurteilt werden."* Its only action is editing the product. Confirming or rejecting an individual offer is not offered.

*Alternative rejected:* showing them like every other card with accept/reject. It would work mechanically and be a treadmill: nothing about the offer is in doubt, the specification is, so the next offer asks again and the user's answers never reduce the queue. Offering a control whose effect the user would reasonably misread is worse than offering none.

*Protects:* "The spec is the single source of truth." A question about the spec has to be answered in the spec.

### Answering sends no alert

The next scheduled run evaluates the resulting price point.

*Alternative rejected:* running `runAlertForProduct` after a confirmation. Three counts against it: the user is looking at the price, so notifying them announces what they just read; a delivered push cannot be withdrawn, which would make the answer irreversible and kill the undo the mockup asks for; and it would be a second entry point into alerting, so the dedup rule would have to be correct in two places.

*Protects:* alert dedup — by not creating a second path that has to reimplement it.

### Undo reverses every effect, in one transaction

Taking back an answer reopens the item, deletes the price point it wrote, removes the `matches` decision, and removes any learned rule from the spec.

*Alternative rejected:* an undo that only reopens the item. A spec left holding a rule learned from a withdrawn answer would keep auto-deciding offers on grounds the user retracted — the worst kind of residue, because the rule is invisible on the review screen and only shows up as offers that stopped appearing.

*Protects:* "Confirmation matches consequence." Undo is what lets confirmation stay a single click; a partial undo would force a confirmation dialog instead.

### Answered questions stay readable, and reversible from there

The review screen keeps an "answered" view listing resolved items with their decision. Reversal is available there, not only from the toast that follows the click.

This started as an open question and was settled by checking: the detail screen's offer list is built from **price points**, with `matches` consulted only to label a row `verified` or `needs-review` (`detail.ts:194–251`). A rejected offer never had a price point — the pipeline writes none for an uncertain offer, and rejecting writes none either. It therefore appears on no screen at all.

So without this, an undo toast would be the entire correction window for a decision that permanently removes an offer from every future run. A mistaken rejection would be unreachable minutes later and indistinguishable from an offer that simply stopped being listed.

*Alternative rejected:* making the detail screen list rejected offers. It would put offers with no price into a table whose columns are price, unit and delta, and the one thing that table must never do is show a row whose price is not real.

*Protects:* "A control is either absent or it works." An undo that quietly expires is the third thing — present, and not working when it is needed.

### Resolution is a Server Action returning a result

Following `app/produkte/actions.ts`: mutations return an error result rather than throwing, because a Server Action that throws surfaces as a silent no-op.

## Risks / Trade-offs

**A migration adds columns to a table both processes write** → `review_items` is written by the worker and read by the app. Generate and apply the migration before running either; a worker on the old schema would fail its inserts. Single-user local SQLite, so no coordinated rollout is needed — but the two terminals must both be restarted.

**`matches` gains a nullable column with meaning only sometimes** → `bundle_count` is null for every existing row and for every offer whose unit resolved normally. Nullable-with-meaning is how columns rot. Mitigation: it is read in exactly one place (re-seeing a decided offer), and that read must treat null as "resolve normally", never as a count.

**Suppression makes a wrong answer permanent** → a mistaken rejection removes an offer from every future run. Verified during design: a rejected offer appears on no other screen, because the detail screen's offer table is built from price points and a rejected offer has none. Mitigation: the answered view above, which keeps every decision readable and reversible for as long as it stands.

**The learned rule is a substring match** → `mustInclude` is a case-insensitive substring test. A token learned from one merchant's title ("91H") may exclude a legitimate offer that writes it differently ("91 H"). Mitigation: generalising is opt-in per answer, the rule is visible on the product, and undo removes it. This is a real limitation of the deterministic filter, not something this change can fix.

**`not-discriminating` grouping can hide a genuine per-offer problem** → if the reason is misclassified, its offers disappear into a product-level message. Mitigation: the grouped entry names how many offers it covers and lists them, so the evidence is still on screen.

**Answering has no effect until the next run, for offers not yet seen** → a learned rule only changes what happens the next time the pipeline runs, which by default is tomorrow at 06:00. The screen must not imply the queue was cleaned up more than it was.

## Migration Plan

1. Add columns to `review_items` (`reason_rule`, `reason_detail`, `decision`, `decided_at`) and `bundle_count` to `matches`; `pnpm db:generate`, then `pnpm db:migrate`.
2. Existing open review items have no structured reason. They are readable and answerable — the reason is only needed to group `not-discriminating` items, and an item without one is shown as an ordinary question. No backfill; `pnpm db:seed` wipes the tables in development anyway.
3. Pipeline change (consult `matches`, store the structured reason) and the screen can land together; neither is useful alone.

Rollback is dropping the columns, which loses recorded answers. Since the answers are what this change exists to keep, rollback means reverting the change entirely rather than the schema alone.

## Open Questions

- **Should a learned rule apply retroactively?** A new `mustInclude` token could reject offers already accepted and already in the price history. Recomputing history would rewrite measurements that were correct when taken; leaving it alone means the chart contains points the current rules would reject. The design assumes **leave it alone** — history records what was measured, not what the current rules think of it — but nothing yet states that as a requirement.
