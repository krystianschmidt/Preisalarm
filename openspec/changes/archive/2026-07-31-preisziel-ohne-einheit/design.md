## Context

`PriceView` is `{ formatted, unitLabel, basis }`. `makePriceView` computes `unitLabel` from quantity and basis, returning null only for single-item products. The view models build it correctly everywhere — `product.ts` builds the target and the current price through the same call with the same quantity and basis.

`Price` in `src/components/ui/primitives.tsx` renders the pair as `inline-flex flex-col items-end`, bold, in one of two sizes. Every consumer that wanted a different shape read `view.formatted` instead.

Four such readers exist. Three are defects; the fourth, in `app/alarme/page.tsx`, was written deliberately with a comment justifying it.

## Goals / Non-Goals

**Goals:**

- No amount derived from a `PriceView` renders without its label.
- The correct path exists for the shapes call sites actually need, so the escape hatch stops being the only way.
- Whether the rule holds is answerable by one grep.

**Non-Goals:**

- **A lint rule.** The project's position is explicit: a rule that half-works gets disabled and then enforces nothing. `view.formatted` is legitimate inside the primitives module and nowhere else, which a single grep answers precisely.
- **Making `formatted` private.** It would mean the primitives could not read it either, and a branded or accessor-wrapped type buys nothing a grep does not already give.
- **Changing view models.** The labels are computed correctly and discarded at render.
- **Redesigning the KPI or table layout.** The change is which component renders a number.

## Decisions

### An inline variant rather than props on `Price`

A separate export that renders amount and label on one line.

*Alternative rejected:* a `layout="inline"` prop on `Price`. It reads well and it makes the wrong thing easy: the two layouts differ in weight, colour, alignment and element structure, so the component would become a switch with two bodies and every future variant a third branch. Two small components each doing one thing are easier to read than one doing two.

*Alternative also rejected:* leaving `Price` alone and formatting the label at each call site. That is the current situation with extra steps — the pair would be reassembled by hand, which is what binding them was meant to stop.

### No way to suppress the label

The variant takes a `PriceView` and renders whatever label it carries.

*Reason:* `unitLabel` is already null for a single-item product, so nothing renders and no suppression is needed. An option would exist solely to be used at the next call site where the label seemed to clutter — which is precisely how this defect arose.

*Protects:* "A price is never rendered without its unit for a multi-quantity product."

### The alerts screen loses its exception

`app/alarme/page.tsx` uses the variant like the rest.

*Reversing my own reasoning.* The comment there argues the target shares a basis with the value stacked above it, so stating the unit once is enough. In a vertical pair being read together that is defensible; in a column being scanned it is the same bare number as everywhere else, and the reader has to reconstruct which line the label belonged to. Once the inline variant exists, keeping an exception costs more to explain than to remove.

### The rule is enforced by a grep, and the grep is written down

`view.formatted` outside `src/components/ui/primitives.tsx` is a review finding.

*Reason:* it is exact — there is no false-positive shape, unlike the hex-colour rule the project already declined to automate for that reason. Writing the command in the convention makes it a check anybody can run rather than a habit anybody can forget.

## Risks / Trade-offs

**The inline label lengthens a table cell** → "480,00 € für 4 Stück" in a column sized for "480,00 €". The target column is the widest-tolerant of the numeric columns and the label is small and muted; if it still does not fit, the column gets more room rather than the label being dropped. Dropping it is the defect.

**Two price components invite picking the wrong one** → they differ visibly, and picking the less apt one is a cosmetic mistake. Picking `.formatted` was a correctness mistake. Trading the second for the first is the point.

**A future call site still reaches for `.formatted`** → possible; the grep is the answer, and it stays possible under any approach short of a type change that buys little. Recorded in the convention so the next reader knows to run it.

## Migration Plan

No schema, no data, no migration.

1. The inline variant, with the four call sites converted one at a time.
2. Walk each converted screen against the seed — which now contains a per-item product, so the label is visible rather than theoretical.
3. Grep for `view.formatted` outside the primitives module; the result should be empty.
4. Record the convention and the finding.

Rollback is reverting the call sites; the variant is additive.
