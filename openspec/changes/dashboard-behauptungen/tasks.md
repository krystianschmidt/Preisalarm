> **Small change, and it should stay small.** No schema, no dependency, no key, no quota. Most of it is tests; the production change is expected to be one caption.
>
> **Tests first, against current behaviour.** The saving-figure skip has never run. If any of the three branches fails, this change stops and the defect gets its own — the rule the previous change established, and the first chance to honour it.
>
> **Not for the coverage number.** These branches are worth testing because the attention list's failure mode is silence: a product that should have surfaced simply does not, and nothing reports it.

## 1. Pin what the figure actually covers

- [x] 1.1 Test that a product tracked **without a target** contributes nothing — a legitimate state, not a gap
- [x] 1.2 Test that a product with history but **no comparable value** contributes nothing, which is the `awaitingClarification` case
- [x] 1.3 Test that a product **at or below target** contributes nothing — already specified, currently untested at this level
- [x] 1.4 Test that an omitted product is **not** added as a zero — the sum and the count must both reflect the omission
- [x] 1.5 Expect these to pass: the arithmetic is believed correct and the defect is the label. If one fails, stop here

## 2. The two silent attention branches

- [x] 2.1 Test that a product with a rising trend and no target reached is surfaced, with the distance where one is known
- [x] 2.2 Test that a rising price which is still at or below target is **not** surfaced
- [x] 2.3 Test that a product with unattributable offers is surfaced, with that reason and not another
- [x] 2.4 Test that the three reasons are distinguishable — they call for different responses, so a shared wording would be a defect
- [x] 2.5 Test the empty case reads as a positive state

## 3. Say what the figure covers

- [x] 3.1 Carry the number of products the figure was drawn from out of `buildDashboard`
- [x] 3.2 Caption states it. If it does not fit the KPI card, drop „Differenz zu allen Zielen" rather than adding a line — that phrase is the inaccurate part
- [x] 3.3 Do **not** change which products are summed; the exclusions are individually correct
- [x] 3.4 Do **not** cross-reference the attention list from the KPI — two independent panels, coupled to describe a coincidence
- [x] 3.5 Look at the rendered card against the seed before settling the wording

## 4. Close out

- [x] 4.1 Decide `loadDashboard`: test it only if it is cheap given the existing helpers; otherwise say so in the finding rather than leaving it ambiguous
- [x] 4.2 `pnpm verify`
- [x] 4.3 `pnpm build`
- [x] 4.4 `pnpm coverage`; update `docs/findings/test-coverage.md`, which names this module as the next candidate — including what remains and why
- [x] 4.5 Record in the finding that the exclusions are correct, so a later reader does not „fix" a sum that is right
- [x] 4.6 `openspec validate dashboard-behauptungen --type change --strict`
