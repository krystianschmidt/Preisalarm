## Why

The product list renders a price target without saying what it covers, next to a current price that does say so.

```
Winterreifen 205/55 R16     512,40 €       480,00 €     +6,7 %
                            für 4 Stück    ← nothing

LED-Lampen E27 warmweiß       5,49 €         4,50 €     +22,0 %
                            pro Stück      ← nothing
```

`price-presentation` states this in as many words: *"A price shown without a unit label for a multi-quantity product is a defect regardless of whether the number is correct."* For the bulbs the bare 4,50 € sits directly beside "5,49 € **pro Stück**", so reading it as a pack price is the natural reading. For the tyres the misreading is a factor of four.

**The cause is not three forgetful call sites.** `PriceView` binds amount and label so they cannot be separated, and `Price` is the component that renders the pair. But `Price` renders one shape: a right-aligned, stacked, bold block. It fits the current-price column and the detail hero and fits nowhere else. A target column wants a muted number; a sentence wants it inline. Both reached for `view.formatted` — and unwrapping the value is exactly what the binding exists to prevent.

So the escape hatch was taken because the correct path did not exist. Three call sites did it:

- `app/produkte/page.tsx` — the target column, in a table beside a labelled price.
- `app/page.tsx` — „Ziel {…} · {…}" on the reached-targets card.
- `app/produkte/[id]/page.tsx` — the „Preisziel erreicht" banner, which unwraps the *current* price.

This went unseen because until an hour ago all four seeded products used `total`, and the tyres were the only multi-quantity one — with no target rendered where the missing label would be noticed. The seed change that added a per-item product surfaced it on its first walk.

## What Changes

- **`Price` gains an inline variant** that renders amount and label on one line, muted, for table cells and running text. That is the shape the three call sites needed and could not get.
- **The three call sites use it.** No amount rendered from a `PriceView` reaches the screen without its label.
- **`app/alarme/page.tsx` is changed too**, reversing a judgement I made when writing it: the target there unwraps `.formatted` with a comment arguing the unit is stated once on the stacked value above. In a scanned column that argument is weaker than it looked, and once an inline variant exists the reason for the exception is gone.
- **`view.formatted` has no legitimate caller outside `src/components/ui/primitives.tsx`.** That is one grep, checkable in review — deliberately not a lint rule, because this project's stated position is that a rule which half-works gets disabled and then enforces nothing.
- **No suppression option on the variant.** For a single-item product `unitLabel` is already null and nothing renders; an opt-out would only ever be used to reintroduce this defect.
- **Not in scope:** the seed states this was found by. `seed-schwere-zustaende` is paused at 4/27 and resumes after this.

## Capabilities

### Modified Capabilities

- `price-presentation`: "Unit label wherever a category price appears" gains that the obligation holds for a **target** as much as for a current price, and that it is not satisfied by a label attached to a different amount nearby. The requirement is already correct in principle; what it does not say is that a neighbouring label does not count.

## Impact

- `src/components/ui/primitives.tsx` — the inline variant beside `Price`.
- `app/produkte/page.tsx`, `app/page.tsx`, `app/produkte/[id]/page.tsx`, `app/alarme/page.tsx` — four call sites.
- `docs/findings/` — how the defect survived: the component offered one shape, and the seed could not reach the state that shows it.
- `CLAUDE.md` — the UI convention already says a price is never rendered without its unit; it should say that unwrapping `PriceView` is how that gets broken.
- No view-model change expected: the labels are already computed correctly, they were being discarded at render.
- No schema, no dependency, no key, no quota.
