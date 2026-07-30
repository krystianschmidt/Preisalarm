> **Found by walking, so verify by walking.** The seed now contains a per-item product (`LED-Lampen E27 warmweiß`, target 4,50 € pro Stück) and a multi-quantity per-set one (the tyres, 480 € für 4 Stück). Both must read correctly on every screen touched here.
>
> **The view models are not at fault.** `unitLabel` is computed correctly and thrown away at render. If a fix needs a view-model change, stop — that means the diagnosis was wrong.
>
> **`seed-schwere-zustaende` stays paused** at 4/27 and resumes after this. Do not seed anything further here.

## 1. The shape that was missing

- [x] 1.1 Inline price rendering beside `Price` in `src/components/ui/primitives.tsx`: amount and label on one line, muted, for table cells and running text
- [x] 1.2 No option to suppress the label — `unitLabel` is already null for single-item products, so an opt-out could only ever reintroduce this defect
- [x] 1.3 Takes a `PriceView`, never an amount and a label separately; splitting them at the signature is the same mistake one level up
- [x] 1.4 Handle the null view the way `Price` does, so a call site cannot get a different empty state depending on which it picked

## 2. The three defects

- [x] 2.1 `app/produkte/page.tsx` target column — the one found first, beside a labelled current price
- [x] 2.2 `app/page.tsx` reached-targets card, „Ziel …" in a running line
- [x] 2.3 `app/produkte/[id]/page.tsx` „Preisziel erreicht" banner — note this unwraps the **current** price, not the target
- [x] 2.4 After each: `pnpm db:seed` is already done, so just reload and read the tyres and the bulbs

## 3. The exception that stops being one

- [x] 3.1 `app/alarme/page.tsx` target line — reverses a deliberate judgement; remove the comment that argued for it rather than leaving it contradicting the code
- [ ] 3.2 Walk `/alarme`: the seeded alert has no recorded target, so this line may not render at all. If it does not, say so rather than claiming it was checked — **not done**: the only seeded alert has no threshold, so `entry.threshold` is null and the line does not render. It becomes walkable when `seed-schwere-zustaende` group 4 writes an alert carrying its full comparison

## 4. Make the rule checkable

- [x] 4.1 `grep -rn "\.formatted" app/ src/components/` — outside `primitives.tsx` and the `Delta` view, the result must be empty
- [ ] 4.2 Record that command in `CLAUDE.md`'s UI conventions, next to the existing „a price is never rendered without its unit"
- [ ] 4.3 Do **not** add a lint rule; the project's position on half-working rules stands

## 5. Close out

- [ ] 5.1 `pnpm verify`
- [ ] 5.2 `pnpm build`
- [ ] 5.3 Walk all four screens against the seed, reading the bulbs and the tyres specifically
- [ ] 5.4 Record in `docs/findings/` how this survived: the component offered one shape, and no seeded product could show the gap
- [ ] 5.5 `openspec validate preisziel-ohne-einheit --type change --strict`
