## Context

A product's specification is stored serialized in `products.spec_json` and validated on every read by `parseSpec`. Three things can currently change it: `createProduct` writes it once, `amendThreshold` replaces the price target, and `amendMatchRules` adds or removes a single `mustInclude` token when a review answer is generalised. Everything else — required attributes, brand allowlist, quantity, condition, search queries, title — is written once by the definition chat and then frozen.

The detail screen renders a subset of it read-only (`buildSpecEntries`), and does not show search queries or `mustInclude` at all.

Three existing mechanisms constrain how editing may work:

1. **`handleOffer` consults `findDecidedMatch(productId, url)` before classifying.** This is what makes an answered review question stay answered, and `pnpm review:check` exists to prove it. It also means the stored decision, not the specification, is what decides a known offer.
2. **`guardProducedSpec` rejects a `requiredAttributes` key with no matcher**, naming the key. Such a key escalates every offer for that product to `uncertain` forever and no review answer can clear it — the sharpest failure the definition path can cause.
3. **The threshold lives in two places** — inside `spec_json` and in the lifted `threshold_amount` / `threshold_scope` columns the worker reads. `updateThreshold` writes all three in one transaction for that reason.

## Goals / Non-Goals

**Goals:**

- A product whose specification cannot decide anything can be sharpened, and the review entry that says so goes away because it was answered, not because it was dismissed.
- An edit that adds a constraint actually applies to offers already seen.
- Nothing the editing form does not show can be lost by using it.
- The rule about uncheckable attribute keys holds for typed input exactly as it does for generated input.

**Non-Goals:**

- **Editing through the definition chat.** Considered and rejected below.
- **Changing `type`** between `concrete` and `category`. It selects which fields mean anything; changing it is closer to deleting the product and making a new one, and the price history would then describe a different question.
- **Re-running the pipeline on save.** A sharpened specification is applied by the next scheduled run. Searching from a form would spend metered quota on a keystroke.
- **Retroactively removing price points** that a sharpened specification would no longer have accepted. A price point is a measurement that was really taken; deleting history to match a later opinion is the mirror image of the falsehood the alert screen refuses.

## Decisions

### Amend a parsed specification, never rebuild one from form fields

`amendSpec(spec, patch)` takes the parsed specification and a partial, applies it, and validates the result — the same shape as `amendThreshold` and `amendMatchRules`, generalised.

*Alternative rejected:* constructing a fresh object from the form's inputs. It is the obvious implementation and it fails silently: `searchQueries`, `matchRules` and both attribute maps have defaults, so a specification missing all of them still validates. The product would keep running and quietly match the wrong things. This is not hypothetical — the comment on `amendThreshold` exists because the shortcut was considered there first.

*Protects:* "The spec is the single source of truth." A source of truth that a form can silently truncate is not one.

### Sharpening a specification invalidates the match decisions made under it

Saving a specification change deletes the product's rows in `matches` — inside the same transaction as the write.

*Alternative rejected:* leaving them. `handleOffer` reads `findDecidedMatch` **before** it classifies, so an offer accepted while the specification was vague stays accepted forever. Add `mustMatchBrand`, add three required attributes, tighten every token — the offer keeps being measured, because nothing ever asks the filter about it again. The edit would appear to work. That failure is invisible: no error, no warning, just a product that ignores its own specification.

*Alternative also rejected:* invalidating only `accepted` rows, keeping `rejected` ones. Tempting, because a rejection under a vaguer specification looks like it must still hold under a stricter one. It does not: an edit can also *loosen* — removing a brand from the allowlist, dropping a `mustInclude` token, changing `condition` from `new` to `any`. A kept rejection would then permanently hide offers the user has just asked to see, and it would be invisible in exactly the same way.

*Trade-off accepted:* answered review questions for that product come back. That is correct rather than unfortunate — the answer was given about a different specification. What must not happen is losing the *learned* rules: those live in `spec.matchRules.mustInclude`, part of the document being edited, and survive because the edit amends rather than rebuilds.

*Protects:* "The spec is the single source of truth", against a cache of decisions that outlives it.

### Only the specification question is closed by the edit, and only when the edit answers it

Amending a specification resolves the product's open `not-discriminating` items with `decision: "spec-amended"` — but only when the amended specification actually discriminates, meaning it now carries required attributes or a brand constraint. Every other open item is left alone.

That decision value has existed in the schema since the review queue was built and has never been written by anything. It was reserved for this: it is explicitly *not* a verdict on the offer, it records that the question was about the specification and was settled by changing it.

*Alternative rejected:* closing all of the product's open items. Their questions are about individual offers — an uncheckable attribute, an unresolvable unit — and an edit does not answer those. Closing them would discard genuine questions under cover of a bulk action.

*Alternative also rejected:* closing the specification question on any save at all. An edit that adds a search query or fixes a typo leaves the specification exactly as undecidable as before. The queue would empty and refill on the next run with nothing learned, which is worse than not emptying: it teaches the user that working the queue does nothing.

*Alternative also rejected:* deleting the items. The offers they carry are the evidence of what was ambiguous, and the answered list is where a resolution can be inspected afterwards.

Items the user answered earlier are a separate matter and are not touched. They are already resolved; what brings their offers back is the discarded match decisions, and they return as *new* questions asked under the new specification — which is the correct thing for them to be.

*Protects:* "On doubt, ask — never decide silently", from the other side: do not un-ask on doubt either.

### One guard for the attribute keys, wherever they come from

The check `guardProducedSpec` performs against `MATCHED_ATTRIBUTE_KEYS` applies to the edit path, and by the same code — extracted rather than reimplemented.

*Alternative rejected:* trusting a select element to constrain the input. A select is a good affordance and no guarantee: the Server Action is the boundary, and the form is not the only way to reach it. Two copies of the rule would also drift the moment a matcher is added, and the failure of the stale copy is a product that can never be reviewed.

*Protects:* "An attribute key with no matcher escalates the offer" — the escalation is the safe behaviour, but only if the key can never get in.

### Quantity and threshold scope are edited together, or the change is refused

Changing `quantity` while a `priceThreshold` with `scope: "total"` exists changes what the target means without changing its number.

*Alternative rejected:* editing quantity alone and leaving the threshold. «480 € für 4 Stück» silently becomes «480 € für 2 Stück» — a target the user never set, on the field where this project has already decided that a bare number is a defect.

*Protects:* "Price per unit vs. per set", at the one moment the two can be desynchronised by a single field.

### A structured form, not the definition chat

The editing surface is a form on the product detail screen.

*Alternative rejected:* re-entering the definition chat seeded with the current specification. It is attractive — one definition path instead of two, and the chat is exactly the tool for "this is too vague". Three things decide against it. It returns a *complete* specification, which is reconstruction wearing the guard's clothes; making it safe would need a diff the user confirms, which is a form again with more steps. It needs `ANTHROPIC_API_KEY`, and three changes in this repository are already stalled on missing credentials — this one is testable offline end to end. And the fields at issue (a token, a brand, a size) are ones the user knows exactly; inference is not the bottleneck.

*Kept open:* the chat as a second, optional route later. Nothing here forecloses it, because both would go through `amendSpec` and the same guard.

### The threshold edit moves into the same path

`updateThreshold` becomes a caller of `updateSpec` rather than a parallel writer.

*Alternative rejected:* leaving it. Two write paths into one document is how the lifted `threshold_amount` columns and `spec_json` drift apart, which is precisely the failure `updateThreshold`'s transaction was written to prevent. One path, one transaction, one place to be right.

*Caveat:* the threshold edit currently does **not** invalidate matches, and must not start to. A changed price target changes nothing about whether an offer *is* the product. Invalidation belongs to the fields the filter reads — which means `updateSpec` decides invalidation from what actually changed, not from being called.

## Risks / Trade-offs

**Invalidating matches costs re-review** → a product with a long answered history returns to the queue after one edit. Bounded by the fact that a re-run reclassifies deterministically: only genuinely uncertain offers come back as questions, and the learned `mustInclude` tokens survive in the specification. Still worth stating in the confirmation, because the user is choosing it.

**A save that changes only the title also invalidates** if invalidation is decided by "was `updateSpec` called". Mitigated by comparing the fields the filter actually reads — `requiredAttributes`, `brandAllowlist`, `condition`, `matchRules`, `quantity` — and skipping invalidation when none of them moved. Getting this wrong in the safe direction (invalidating too often) is a cost; the unsafe direction is the silent failure above.

**Editing while the worker is mid-run** → the run reads the specification once per product and writes matches afterwards, so a save during a run can be overwritten by decisions from the old specification. Single user, one daily run, and WAL with `busy_timeout` already serialises the writes; the exposure is one run. Not worth a lock, worth a sentence in the findings.

**The form grows into a second definition surface** → the more it can express, the more it competes with the chat. Held to fields that exist in the specification today; new fields arrive through the chat and the schema, not by being invented in a form.

## Migration Plan

No schema change. `matches` rows are data, not structure, and their deletion is the change's own behaviour rather than a migration.

1. `amendSpec` and the extracted key guard, with tests, before any UI.
2. `updateSpec` in `src/db/mutations.ts`: one transaction covering `spec_json`, the lifted threshold columns, match invalidation and review reopening. `updateThreshold` reduced to a caller.
3. The detail screen shows what is editable — including search queries and `mustInclude`, which it currently omits — then makes it editable.
4. Extend `pnpm review:check` to prove the invalidation, since it already proves the property invalidation has to break.

Rollback is removing the editing surface; `amendSpec` and the guard are additive and harmless on their own.
