> **No API key, no search quota.** This change is testable end to end offline, which is why it was picked over three others that are stalled on missing credentials.
>
> **The one thing that must not be got wrong** is invalidation. If a sharpened specification does not discard the match decisions made under the old one, the edit stores, displays, and does nothing — `handleOffer` consults `findDecidedMatch` **before** it classifies, so a once-accepted offer is never asked about again. There is no error to notice. Write the failing test first: accept an offer under a vague specification, add a constraint it violates, run again, and watch it be measured anyway.

## 1. Amendment in the specification module

- [ ] 1.1 Add `amendSpec(spec, patch)` to `src/lib/spec.ts` — partial applied to the parsed specification, validated, `type` not amendable
- [ ] 1.2 Reduce `amendThreshold` to a caller of it, so there is one amendment rule rather than three
- [ ] 1.3 Test that every field the patch does not name survives — including `searchQueries`, `matchRules` and both attribute maps, which are exactly the ones a reconstruction would drop while still validating
- [ ] 1.4 Test that an invalid patch is rejected with the field named and nothing is stored, and that a multi-field patch with one bad field applies none of it
- [ ] 1.5 Test that no value is defaulted in: an omitted required value is a rejection, not a fill-in

## 2. One guard for attribute keys

- [ ] 2.1 Extract the `MATCHED_ATTRIBUTE_KEYS` check out of `guardProducedSpec` so the edit path and the chat call the same function
- [ ] 2.2 Keep `guardProducedSpec` behaviour identical — its tests must pass untouched, or the extraction changed something
- [ ] 2.3 Reject an uncheckable key from an edit, naming the key
- [ ] 2.4 Test that adding a matcher makes both paths accept the new key without a second edit

## 3. Writing it, and what that invalidates

- [ ] 3.1 Add `updateSpec` to `src/db/mutations.ts`: `spec_json` plus the lifted `threshold_amount` / `threshold_scope` in one transaction, as `updateThreshold` already does
- [ ] 3.2 Decide invalidation from **what actually changed** — `requiredAttributes`, `brandAllowlist`, `condition`, `quantity`, `matchRules` — not from having been called
- [ ] 3.3 Delete the product's `matches` rows when those fields changed, in the same transaction. Both verdicts, not only `accepted`: an edit can loosen, and a kept rejection hides offers just as silently
- [ ] 3.4 Resolve open `not-discriminating` items with `decision: "spec-amended"` — but only when the amended specification actually discriminates. The enum value has existed since the review queue was built and has never been written
- [ ] 3.5 Leave every other open review item alone; an edit does not answer a question about an individual offer
- [ ] 3.6 Reduce `updateThreshold` to a caller of `updateSpec`, and prove it still does **not** invalidate
- [ ] 3.7 Test the invalidation both ways: a tightening edit stops a previously accepted offer, a loosening edit admits a previously rejected one
- [ ] 3.8 Test that a title-only edit keeps the decisions
- [ ] 3.9 Test that learned `mustInclude` tokens survive an edit that discards decisions
- [ ] 3.10 Test that a failed write leaves specification, lifted columns, matches and review items all untouched

## 4. Showing what there is to edit

- [ ] 4.1 Extend `src/lib/view/detail.ts` to expose search queries and `matchRules.mustInclude`; both are currently dropped
- [ ] 4.2 Render them in the specification card — a learned rule the user cannot see is a constraint they cannot withdraw
- [ ] 4.3 Mark which entries came from a review answer, if that is distinguishable without guessing; otherwise show them plainly rather than inventing a provenance

## 5. The editing surface

- [ ] 5.1 Form on the product detail screen, populated from the stored specification
- [ ] 5.2 Fields: title, category, required attributes, optional attributes, brand allowlist, quantity, condition, search queries, `mustInclude`, `mustMatchBrand`
- [ ] 5.3 Type is shown as fixed — not rendered editable and refused on save
- [ ] 5.4 Required-attribute keys offered from the matcher table rather than free text; the guard still runs, because the form is not the only way to reach the action
- [ ] 5.5 Changing `quantity` while a total-scope threshold exists shows what the target will then mean, before saving
- [ ] 5.6 Say before saving that recorded decisions will be discarded and answered questions may return — and say nothing when the edit touches no field the filter reads
- [ ] 5.7 Server Action returning a result rather than throwing; a throwing Server Action surfaces as a silent no-op
- [ ] 5.8 A rejected edit names the field and leaves the entered values on screen

## 6. The loop the queue promised

- [ ] 6.1 From the review queue's specification question, „Produkt bearbeiten" must land on the editing surface, not merely on the detail screen
- [ ] 6.2 Sharpen a seeded under-specified product and confirm the question leaves the queue as `spec-amended`
- [ ] 6.3 Confirm an edit that changes nothing discriminating leaves the question standing
- [ ] 6.4 Extend `pnpm review:check` to prove the invalidation — it currently proves the property invalidation has to break, so the two assertions belong side by side

## 7. Close out

- [ ] 7.1 `pnpm verify`
- [ ] 7.2 `pnpm build` — the server/client boundary is not lint-enforced and surfaces here
- [ ] 7.3 `pnpm db:seed`, then walk the loop by hand: vague product → review question → edit → question gone
- [ ] 7.4 Record in `docs/findings/` the one-run exposure when a save lands mid-run, and anything the walk-through contradicted
- [ ] 7.5 Update `CLAUDE.md`: the specification is editable, an edit discards the decisions made under it, and why that is not optional
- [ ] 7.6 `openspec validate spezifikation-schaerfen --type change --strict`
