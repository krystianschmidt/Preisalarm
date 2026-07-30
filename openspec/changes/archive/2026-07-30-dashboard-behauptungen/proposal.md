## Why

The dashboard is the only screen that decides what the user should look at. Three of its decisions run in no test, and one of its captions claims more than its figure covers.

**„Ersparnis-Potenzial · Differenz zu allen Zielen".** The figure sums, per product, the gap between the current comparable price and the target. It silently contributes nothing for a product whose comparable price or target is absent — which is right arithmetic and a wrong label. Three kinds of product fall out of it:

- one tracked without a target, which is a documented, legitimate state;
- one with no measurement yet;
- one whose every offer has an unresolved unit — the same product the dashboard is at that moment listing as „Angebote noch nicht eindeutig zuzuordnen".

The last is the sharp one: the screen names the product as needing attention in one panel and drops it from the total in another, under a caption that says „alle Ziele". Nothing is wrong with the number. What is wrong is that it presents itself as complete.

This is the third time this project has met the same shape. The search-consumption figure is presented as a floor because it misses what the worker did not run; the coverage figure carries its date because a bare number decays. Both were resolved by qualifying the number rather than removing it. This one has not been.

**The attention list's other two branches are unexercised.** „Preis gestiegen" and „Angebote noch nicht eindeutig zuzuordnen" appear in no test. They are the mechanism by which a product surfaces at all, and their failure mode is silence: a product that should have been flagged simply is not, and nothing anywhere reports it. The attention list's own requirement covers only the open-review case.

## What Changes

- **The saving-potential caption states what it counted.** The figure stays as it is — the arithmetic is right. What changes is that it says how many products it covers, so it stops implying all of them.
- **A product excluded from that figure is not silently excluded** when it is simultaneously on screen as needing attention. Which specific wording — a count, a note, a distinct treatment — is a design question, not a proposal one.
- **The two unexercised attention branches get tests**, aimed at what their failure costs: a product that should have surfaced and did not.
- **The skip branch in the saving figure gets a test**, because it is the branch that produces the misleading total and it currently runs nowhere.
- **`loadDashboard`'s database read stays untested** unless testing it is cheap; it is a query and a call. Named either way rather than left ambiguous.
- **Not in scope:** changing which products count toward the figure. Excluding an incomparable product is correct; the change is in what the screen says about it.

## Capabilities

### Modified Capabilities

- `product-list-view`: "Dashboard summary" gains that a figure derived from a subset must say so — the requirement currently says "the total distance between current prices and targets", which carries the same completeness claim the caption does. "Attention list" gains the two reasons it does not currently name.

## Impact

- `src/lib/view/dashboard.ts` — the caption, and whatever carries the coverage count. The summing logic itself is expected to stay.
- `tests/view/dashboard.test.ts` — extended, or created if the existing dashboard cases live elsewhere.
- `app/page.tsx` — only if the caption's shape changes what the KPI card renders.
- `docs/findings/test-coverage.md` — this module is named there as the next candidate, twice. Update what it says once the branches are covered.
- No schema change, no dependency, no API key, no search quota.
