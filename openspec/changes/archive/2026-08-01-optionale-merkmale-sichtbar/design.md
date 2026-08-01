## Context

`ProductSpec` carries two attribute maps with intentionally different meanings. `requiredAttributes` are enforced by the deterministic matcher or refused at a storage boundary when no matcher exists. `optionalAttributes` accept arbitrary keys and currently influence no decision; the main spec calls them descriptive until ranking exists.

The detail editor already reads and writes both maps and labels optional values “Beschreibend, nicht geprüft.” The ordinary read view is built separately by `buildSpecEntries` in `src/lib/view/detail.ts`. It renders required attributes, brands, quantity, condition, target, match rules, and search queries, but never reads `optionalAttributes`. Closing the editor therefore hides stored data, including the seed tyre's load and speed ratings, while the surrounding section is titled “Spezifikation.”

The same builder has no direct test of the specification entries. Existing detail tests cover chart, KPI, offer-unit, and review-reason branches; the uncovered paths are precisely learned-rule provenance, strict brand matching, and part of the stored-spec projection.

## Goals / Non-Goals

**Goals:**

- Make every stored optional attribute visible in the ordinary product detail read view.
- State beside those values that they are descriptive and not checked.
- Preserve a visually and structurally clear distinction from required constraints.
- Directly test the stored specification projection, including search queries, match rules, and review provenance.
- Demonstrate the behavior against the existing seeded tyre.

**Non-Goals:**

- Implementing optional-attribute ranking or filtering.
- Promoting optional attributes to required ones or restricting their keys.
- Changing `FILTER_VISIBLE_FIELDS`, match invalidation, review decisions, or offer classification.
- Redesigning the editor or the whole specification card.
- Adding a database migration, dependency, credential, or provider call.

## Decisions

### 1. Render optional attributes as one explicitly descriptive group

`buildSpecEntries` will add one “Weitere Merkmale” entry when `optionalAttributes` is non-empty. Its value preserves every key/value pair in stable object order using the same human labels as required attributes where a label exists. The entry carries a prepared explanation such as “Beschreibend, nicht geprüft,” which the detail page renders with the value.

Grouping keeps the semantic boundary visible: rows above may be active constraints, while this one group is explicitly descriptive. It also avoids duplicate React keys where the same attribute key appears in both maps.

*Alternative rejected:* render optional values as ordinary rows indistinguishable from required attributes. Visibility would improve while truthfulness would get worse: the product-spec contract says they currently affect no match.

*Alternative rejected:* append “(optional)” to every label. “Optional” can mean a preferred criterion and does not say the operative fact — nothing checks it. Repeating the same warning on every row also turns a short definition into noise.

*Protects:* the specification is the source of truth, and a displayed constraint must not promise behavior the matcher does not have.

### 2. Carry the explanation in the prepared view model

Extend `SpecEntry` with an optional explanatory field used only where a value's semantics need stating. The server view model decides why the note exists; the page only renders prepared data. Required attributes receive no “not checked” note, so the warning cannot accidentally deactivate the whole specification visually.

*Alternative rejected:* hard-code the sentence in `app/produkte/[id]/page.tsx` based on the label text. That makes German copy and business meaning depend on a presentation string and gives the component a second interpretation of the specification.

*Alternative rejected:* place one generic paragraph under the card. It would appear even when no optional attribute exists and leave readers to guess which fields it qualifies.

*Protects:* view models prepare meaning server-side; components do not infer it.

### 3. Keep matching and mutation behavior exactly unchanged

The change reads `optionalAttributes` only in the view builder. It does not add them to `FILTER_VISIBLE_FIELDS`, does not call an attribute matcher, and does not alter validation. The existing arbitrary-key guard test and amendment-preservation tests remain the evidence for those boundaries.

*Alternative rejected:* use this visibility fix to implement ranking. Arbitrary optional keys have no general matcher, the pipeline currently stores all accepted prices rather than choosing one ranked offer, and no product rule says how preference should outweigh price. That is a separate design problem, not a hidden side effect of rendering a row.

*Protects:* determinism first. A display change must not silently introduce a new matching decision.

### 4. Test through `loadProductDetail`, not an exported helper

Add assertions to `tests/view/product.test.ts` using the existing temporary SQLite harness. Store a specification with both attribute maps, multiple search queries, `mustInclude`, strict brand matching, and a resolved review row carrying `learnedToken`; then inspect the public `ProductDetailView`.

This proves the projection from the actual stored JSON and review rows. `buildSpecEntries` remains private.

*Alternative rejected:* export `buildSpecEntries` and unit-test a plain object. That would make a private implementation API for coverage and skip the exact database-to-view wiring whose omission caused the defect.

The provenance assertion distinguishes every stored `mustInclude` token from the subset actually learned through review. Inferring provenance from token shape remains forbidden.

### 5. Verify the rendered seed state, not only the view object

After unit tests, seed the gitignored development database and open the tyre detail route. The ordinary closed specification card must show the optional load and speed ratings and the non-enforcement copy. The editor need not be opened to discover them.

*Alternative rejected:* treat the view-model test as proof that the page renders the explanation. Components are deliberately excluded from unit coverage; this repository uses the production build and seed walk as the corresponding evidence.

## Risks / Trade-offs

- **[The specification card becomes longer]** → Render the values as one grouped entry and omit it entirely when the map is empty.
- **[“Not checked” can sound like a defect]** → Use the same established copy as the editor and documentation: descriptive today, without implying future ranking exists.
- **[Arbitrary keys may lack German labels]** → Fall back to the stored key, matching the existing required-attribute presentation rule.
- **[Seed data may be mistaken for a migration requirement]** → Reuse the existing optional attributes; no seed shape or persisted production data changes.
- **[Tests raise coverage without proving the screen]** → Keep the production build and rendered seed walk as explicit close-out tasks.

## Migration Plan

1. Extend the prepared specification entry shape and builder.
2. Render the optional explanation in the existing detail card.
3. Add database-backed view tests for optional attributes and the previously indirect rule/provenance paths.
4. Run the focused suite, full verification, production build, and seeded route walk.
5. Record the finding and update project guidance only where the distinction is not already stated.

Rollback removes the grouped row, explanation rendering, tests, and documentation. No database or stored specification requires migration.

## Open Questions

None. Whether optional attributes eventually influence ranking remains deliberately outside this change.
