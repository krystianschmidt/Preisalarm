> **Found by walking, so verify by walking.** The seed now contains a per-item product (`LED-Lampen E27 warmweiß`, target 4,50 € pro Stück) and a multi-quantity per-set one (the tyres, 480 € für 4 Stück). Both must read correctly on every screen touched here.
>
> **The view models are not at fault.** `unitLabel` is computed correctly and thrown away at render. If a fix needs a view-model change, stop — that means the diagnosis was wrong.
>
> **↑ This turned out to be half true, and the rule did its job.** The list and the dashboard discard a correctly computed label at render. The detail screen's KPI row never computed one — see group 3b, added after the stop.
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
- [x] 3.2 Walk `/alarme`: the seeded alert has no recorded target, so this line may not render at all. If it does not, say so rather than claiming it was checked — was blocked exactly as predicted, then unblocked by `seed-schwere-zustaende` group 4. Walked 2026-07-31: „**Ziel 4,50 € pro Stück**" beside „4,20 € pro Stück" and „−0,30 €", with the Sony entry's unrecorded-target branch on the same screen

## 3b. The same defect one layer down — scope extended after the pause

> Added during implementation, with the user's agreement. The change stopped at
> 11/18 because the detail screen's KPI row had the same defect **in the view
> model**, which the header's „stop if a fix needs a view-model change" rule
> caught. The diagnosis was incomplete rather than wrong: the same requirement,
> a layer the grep cannot see. Half-fixing the row would have been worse than
> leaving it — „Preisziel 4,50 € pro Stück" beside a bare „Bester Preis"
> implies only one of them is per item.

- [x] 3b.1 `KeyFigure` becomes discriminated: `kind: "price"` carries a `PriceView`, `kind: "text"` a string. A count and a percentage have no unit to carry; money does
- [x] 3b.2 „Bester Preis" and „Tiefstpreis" built as prices on the target's basis, not as bare `formatAmount` output
- [x] 3b.3 „Preisziel" stops unwrapping `summary.target`
- [x] 3b.4 The chart's target label built via `formatPriceWithUnit` — an SVG annotation can only be a string, but not one concatenated by hand
- [x] 3b.5 The detail page renders the discriminant; no call site decides whether a figure has a unit
- [x] 3b.6 Test the KPI row, which had no test at all — that is how it came to print two bases without saying which

## 4. Make the rule checkable

- [x] 4.1 `grep -rn "\.formatted" app/ src/components/` — outside `primitives.tsx` and the `Delta` view, the result must be empty
- [x] 4.2 Record that command in `CLAUDE.md`'s UI conventions, next to the existing „a price is never rendered without its unit"
- [x] 4.3 Do **not** add a lint rule; the project's position on half-working rules stands

## 5. Close out

- [x] 5.1 `pnpm verify`
- [x] 5.2 `pnpm build`
- [x] 5.3 Walk all four screens against the seed, reading the bulbs and the tyres specifically — **three of four**: Produkte, Dashboard and Produktdetail walked with both products. `/alarme` could not be, for the reason in 3.2. Also unseen: the dashboard's „Zuletzt erreichte Ziele" card with a multi-quantity product, because none in the seed has reached its target
- [x] 5.4 Record in `docs/findings/` how this survived: the component offered one shape, and no seeded product could show the gap
- [x] 5.5 `openspec validate preisziel-ohne-einheit --type change --strict`
