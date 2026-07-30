> **Small change, and it should stay small.** No schema, no dependency, no key, no quota. Most of it is tests; the production change is expected to be one caption.
>
> **Tests first, against current behaviour.** The saving-figure skip has never run. If any of the three branches fails, this change stops and the defect gets its own — the rule the previous change established, and the first chance to honour it.
>
> **Not for the coverage number.** These branches are worth testing because the attention list's failure mode is silence: a product that should have surfaced simply does not, and nothing reports it.

## 1. Pin what the figure actually covers

- [ ] 1.1 Test that a product tracked **without a target** contributes nothing — a legitimate state, not a gap
- [ ] 1.2 Test that a product with history but **no comparable value** contributes nothing, which is the `awaitingClarification` case
- [ ] 1.3 Test that a product **at or below target** contributes nothing — already specified, currently untested at this level
- [ ] 1.4 Test that an omitted product is **not** added as a zero — the sum and the count must both reflect the omission
- [ ] 1.5 Expect these to pass: the arithmetic is believed correct and the defect is the label. If one fails, stop here

## 2. The two silent attention branches

- [ ] 2.1 Test that a product with a rising trend and no target reached is surfaced, with the distance where one is known
- [ ] 2.2 Test that a rising price which is still at or below target is **not** surfaced
- [ ] 2.3 Test that a product with unattributable offers is surfaced, with that reason and not another
- [ ] 2.4 Test that the three reasons are distinguishable — they call for different responses, so a shared wording would be a defect
- [ ] 2.5 Test the empty case reads as a positive state

## 3. Say what the figure covers

- [ ] 3.1 Carry the number of products the figure was drawn from out of `buildDashboard`
- [ ] 3.2 Caption states it. If it does not fit the KPI card, drop „Differenz zu allen Zielen" rather than adding a line — that phrase is the inaccurate part
- [ ] 3.3 Do **not** change which products are summed; the exclusions are individually correct
- [ ] 3.4 Do **not** cross-reference the attention list from the KPI — two independent panels, coupled to describe a coincidence
- [ ] 3.5 Look at the rendered card against the seed before settling the wording

## 4. Close out

- [ ] 4.1 Decide `loadDashboard`: test it only if it is cheap given the existing helpers; otherwise say so in the finding rather than leaving it ambiguous
- [ ] 4.2 `pnpm verify`
- [ ] 4.3 `pnpm build`
- [ ] 4.4 `pnpm coverage`; update `docs/findings/test-coverage.md`, which names this module as the next candidate — including what remains and why
- [ ] 4.5 Record in the finding that the exclusions are correct, so a later reader does not „fix" a sum that is right
- [ ] 4.6 `openspec validate dashboard-behauptungen --type change --strict`
