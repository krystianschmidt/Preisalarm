## Why

The product detail screen claims to show the stored specification, but it drops `optionalAttributes` from the normal read view. The seeded tyre therefore stores load and speed ratings that are visible only after opening the editor, while the screen gives no stable indication that these values are descriptive and currently do not influence matching.

## What Changes

- Show stored optional attributes in the product detail specification without mixing them with enforced required attributes.
- Label optional attributes plainly as descriptive and not checked, so visibility cannot be misread as an active filter promise.
- Preserve the existing rule that arbitrary optional keys are valid and do not escalate or reject offers.
- Add direct detail-view tests for the complete read model: required and optional attributes, search queries, `mustInclude`, `mustMatchBrand`, and the provenance of rules learned from review answers.
- Verify the seeded tyre exposes its stored optional load and speed ratings in the ordinary collapsed detail view.
- No matching, ranking, database, provider, or product-edit semantics change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `product-detail-view`: The specification read view must include optional attributes and distinguish descriptive values from enforced constraints.
- `product-spec`: Optional attributes remain non-gating, but any presentation of them must state that they are descriptive and currently unchecked.

## Impact

- `src/lib/view/detail.ts` — include optional attributes in the prepared specification entries and carry the non-enforcement explanation as data.
- `app/produkte/[id]/page.tsx` — render the explanation without making the whole specification look inactive.
- `tests/view/product.test.ts` — direct assertions for stored specification completeness, match-rule visibility, and review provenance.
- `src/db/seed.ts` and the existing seed database — no data-shape change; existing optional tyre attributes become observable in the normal screen.
- `docs/findings/spezifikation-schaerfen.md` and `CLAUDE.md` — record the difference between required constraints and descriptive optional attributes where useful.
- No new dependency, migration, credential, live API call, or search quota.
