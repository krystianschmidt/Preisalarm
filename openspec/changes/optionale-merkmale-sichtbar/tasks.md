> **Observed defect, 2026-08-01:** the seeded Winterreifen specification stores `load_index=91` and `speed_rating=H` in `optionalAttributes`; `loadProductDetail(...).spec` and the ordinary closed detail card omit both. The editor contains them, but a read view must not require entering edit mode to reveal stored state.
>
> **No live key, provider request, search quota, notification, dependency, or migration is required.** Tests remain under `tests/setup/no-network.ts`.
>
> **Do not turn visibility into enforcement.** Optional attributes stay arbitrary, descriptive, absent from `FILTER_VISIBLE_FIELDS`, and unused by `classifyOffer`. Ranking remains a separate unsolved problem.

## 1. Prepare the complete specification read model

- [x] 1.1 Extend `SpecEntry` so a server-prepared explanatory note can travel with a value whose semantics need stating
- [x] 1.2 Format every stored optional key/value using the existing German attribute label where available and the raw key as fallback
- [x] 1.3 Add one “Weitere Merkmale” entry when `optionalAttributes` is non-empty, preserving all stored values
- [x] 1.4 Carry the exact German explanation “Beschreibend, nicht geprüft” on that entry
- [x] 1.5 Omit the optional group entirely when the map is empty; do not render a placeholder or dash
- [x] 1.6 Keep required attributes as active-looking constraint rows and do not attach the optional explanation to the whole specification
- [x] 1.7 Leave validation, `FILTER_VISIBLE_FIELDS`, match invalidation, filtering, ranking, and review behavior unchanged

## 2. Render the distinction in the existing detail card

- [x] 2.1 Render a prepared `SpecEntry` explanation directly beside its value in `app/produkte/[id]/page.tsx`
- [x] 2.2 Keep the explanation visually subordinate but readable and associated with the “Weitere Merkmale” row
- [x] 2.3 Preserve the existing definition-list structure and editor position; do not add a second specification panel
- [x] 2.4 Verify entries without an explanation render exactly as before

## 3. Test stored specification completeness

- [x] 3.1 Add a database-backed detail-view test with required and optional attributes and assert both maps reach the public `ProductDetailView`
- [x] 3.2 Assert every optional key/value is present and the group carries “Beschreibend, nicht geprüft”
- [x] 3.3 Add an empty-optional-map case proving no descriptive group is fabricated
- [x] 3.4 Assert multiple stored search queries appear in the specification read model
- [x] 3.5 Assert `mustInclude` and effective `mustMatchBrand` rules appear when stored
- [x] 3.6 Insert a resolved review with `learnedToken` and prove only that token appears under “Davon aus Reviews,” while other `mustInclude` tokens do not acquire invented provenance
- [x] 3.7 Re-run optional-key guard, amendment-preservation, and deterministic-filter tests to prove arbitrary optional keys remain accepted, preserved, and non-gating
- [x] 3.8 Run the focused detail tests under the global network prohibition

## 4. Rendered seed proof and close-out

- [x] 4.1 Run `pnpm db:seed` against the gitignored development database and locate the seeded Winterreifen detail route
- [x] 4.2 Build and serve the production application, then inspect the delivered response with the editor closed
- [x] 4.3 Verify load index `91`, speed rating `H`, and “Beschreibend, nicht geprüft” are visible without opening edit mode
- [x] 4.4 Verify a product with no optional attributes has no empty “Weitere Merkmale” row
- [x] 4.5 Run `pnpm coverage` and update `docs/findings/test-coverage.md` from the observed result without duplicating the total elsewhere
- [x] 4.6 Update `docs/findings/spezifikation-schaerfen.md` with the read/edit parity and the explicit non-enforcement rule
- [x] 4.7 Update `CLAUDE.md` only if the required-versus-descriptive distinction is not already stated clearly enough
- [x] 4.8 Run `pnpm verify`
- [x] 4.9 Run `pnpm build`
- [x] 4.10 Run `openspec validate optionale-merkmale-sichtbar --type change --strict`
