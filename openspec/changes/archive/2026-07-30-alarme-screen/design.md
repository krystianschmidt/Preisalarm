## Context

`alerts` carries `product_id`, `price_point_id`, `sent_at` and `channel`. It is written by `recordAlert` after delivery succeeds, and read by exactly one function — `hasAlertForPricePoint`, which answers the deduplication question. Nothing renders it.

Everything the screen needs is one join away, except the reason. The price comes from the referenced price point; the merchant, URL and title come with it; the product supplies the title and the quantity that makes the amount interpretable. The **threshold** does not: it lives in `products.spec_json`, which `updateThreshold` rewrites whenever the user edits a target.

The alerting layer already has the value at the moment it matters. `decideAlert` compares `comparisonValueOf(point, spec)` against `spec.priceThreshold.amount` and returns `{ owed: true, comparisonValue }` — the threshold is in hand, in the same call, and is discarded.

## Goals / Non-Goals

**Goals:**

- Every sent alert is visible, newest first, grouped by age.
- An entry explains why it fired, and keeps explaining it after the product is edited.
- Nothing is claimed about delivery or availability that was not established.
- The screen costs no quota and changes nothing.

**Non-Goals:**

- **Filters by product or period.** The mockup asks; the list does not warrant them yet. Deduplication means one alert per below-target run, so this grows slowly.
- **Re-sending, dismissing, or deleting an alert.** A delivered push cannot be withdrawn, and a second path into alerting would be a second place the dedup rule has to be right.
- **Backfilling thresholds onto existing rows.** They genuinely do not have the value.

## Decisions

### The whole comparison is stored on the alert, not read from the product

`alerts` gains `threshold_amount` (minor units), `threshold_scope`,
`comparison_value` (minor units) and `quantity`.

**This started as two columns and became four during implementation.** The
correction is worth recording, because the first two are the ones that look
sufficient:

- `comparison_value` is **not** recoverable from the price point. Turning a
  listed price into a comparable one needs the offer's bundle count *and*
  `spec.quantity`, and quantity sits in the same editable document as the
  threshold. With only the threshold stored, the delta — the number the entry
  is actually about — would still be reconstructed from configuration that may
  have moved.
- `quantity` decides what the two amounts *mean*. With `scope: "total"` and
  quantity 4, «480 €» is the price of a set; the identical number relabelled
  «pro Stück» is a different claim by a factor of four. Storing the amounts
  without it saves the numbers and borrows their labels from today's product.

So the rule is **all four or none**: a partial record renders as unknown rather
than being completed from the current specification.

*Alternative rejected:* joining the product and showing its current target. It is free and it is wrong the moment anyone edits a threshold — which the interface actively invites on the detail screen. The failure is silent and total: the screen would state a reason that was never the reason, on a screen whose only job is to be trustworthy about the past.

*Alternative also rejected:* showing no target at all, keeping the change read-only. Honest, and it guts the entry: "268,99 € am 26.07." does not say why anything happened. The record would remain a log rather than an account.

*Protects:* "Do not fabricate system state." Rendering today's configuration as a historical cause is exactly that, with the extra hazard that it looks right until the day it doesn't.

### Raw inputs, mirroring how the threshold is already lifted

The threshold pair matches `products.threshold_amount` / `threshold_scope` — integer minor units and the same basis enum. `comparison_value` is the same representation, and `quantity` is a plain count.

*Alternative rejected:* storing the formatted comparison, or the delta. A formatted string cannot be recomputed against a different currency or re-rendered per unit; a stored delta hides its inputs. What is stored is what the decision read: two amounts, the basis they share, and the count that basis refers to. Every label and the delta are derived from those at read time, so a wording change never needs a migration.

*Protects:* money stays integer minor units end to end, and per-unit versus per-set stays explicit rather than implied by a number.

### Null means unknown, and says so

Existing rows get no value, and the entry renders "Ziel von damals nicht aufgezeichnet".

*Alternative rejected:* a default of the current target. That is the rejected decision above wearing a different hat, and it would be applied precisely where the truth is least available.

There is exactly one such row in any real database — the one the seed writes — so this branch is visible in development from the first `db:seed`, which is the right place for it to be exercised.

### Grouping by age, computed on the server

Heute / Diese Woche / Älter, decided in the view module against a timestamp the page supplies.

*Alternative rejected:* grouping in the component. It needs "now", and reading a clock during render is impure — the same defect the chart's range buttons already had, found by lint and fixed by passing the moment in as a prop. Doing it server-side avoids re-introducing it.

### The channel is named, delivery is not asserted

The entry shows the channel and no tick, no "delivered", no "received".

*Alternative rejected:* a delivery badge. The record proves the notification service returned success. Nothing in this project has ever confirmed that a push arrived — that gap is written down in `docs/findings/ntfy-zustellung.md`. A badge would quietly close a finding that is still open.

## Risks / Trade-offs

**A migration on a table the worker writes** → additive and nullable, so an old worker binary writing without the new columns still succeeds. Both processes must still be restarted after `db:migrate`; single-user local SQLite, so no coordinated rollout.

**Two representations of the threshold now exist** — on the product (current) and on the alert (historical) — and they are *supposed* to disagree. Anything reading them together must know which question it is asking. Mitigated by naming: the alert's is the threshold that *fired*, and the view model never exposes both on one entry.

**The screen renders a price whose unit resolution came from the price point** → an alert can only exist for a resolved point, since `decideAlert` declines an unresolved unit. So the "unknown unit" branch is unreachable here; the amount is always rendered with its basis rather than bare.

**A deleted product takes its alerts with it** → cascade, already the case. An alert for a product that no longer exists cannot be shown and should not be; there is nothing to link to.

## Migration Plan

1. Add `threshold_amount`, `threshold_scope`, `comparison_value` and `quantity` to `alerts`; `pnpm db:generate`, `pnpm db:migrate`.
2. Existing rows keep nulls. No backfill — see the decision above.
3. `recordAlert` starts writing them; the screen and the seed can land in the same step.

Rollback is dropping the four columns, which loses only the historical reasons captured since. The dedup rule does not read them, so alerting is unaffected either way.
