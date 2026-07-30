## Why

Every alert the system sends is recorded, and nothing ever shows that record to anyone. `hasAlertForPricePoint` is its only reader, and it answers a machine's question — "did I already announce this price point?" The row exists purely to make future runs silent. The user, who received a push on their phone, has no way to look up what it was about, when it happened, or what price triggered it.

That is the wrong half of a promise to keep. The dedup rule is deliberately derived rather than stored precisely so that "already announced" survives a restart — but the thing it protects, *not being told the same thing twice*, is invisible from the other side. If a user thinks an alert was missed, or was sent twice, there is nowhere to check.

**This looks like a read-only screen and is not quite one.** Building it surfaced a gap in what the record contains:

- **The threshold that fired is not stored.** `alerts` carries product, price point, timestamp and channel. The target lives in the product's specification and can be edited at any time. A history screen showing "Ziel 480 €" beside a three-week-old alert would be showing *today's* target as though it were the reason that alert fired. After one threshold edit, that is a quiet falsehood on a screen whose entire purpose is traceability.

Two more things the record cannot support, and the screen must not pretend otherwise:

- **"Delivered" means the request was accepted**, not that a phone buzzed. The row is written only after delivery succeeds — that ordering exists so a failed send never silences a product — but no real ntfy notification has ever been sent from this project. Rendering a confident "zugestellt" would upgrade an unverified HTTP result into a claim about the user's phone.
- **The mockup's "noch verfügbar" versus "Angebot evtl. abgelaufen"** cannot be known without re-fetching the offer, which would spend search quota from a screen the user opened to *read*. Asserting it without checking would be inventing system state, which this shell has refused since the worker-status line.

## What Changes

- An **`/alarme` screen**: every alert that was sent, newest first, grouped by Heute / Diese Woche / Älter as the UI specification asks.
- Each entry shows the **product**, the **price that triggered it**, the **target that was in force at the time**, the delta between them, the merchant, when it was sent, and a link to the offer.
- **The triggering threshold is recorded with the alert**, so a row explains itself and stays true after the product is edited.
- Rows recorded before this change have no stored threshold and say so, rather than borrowing the current one.
- The channel is shown as what it is — the transport that accepted the message.
- The sidebar's Alarme entry stops being marked unavailable.

Explicitly **not** in scope:

- **Filtering by product or period.** The mockup asks for it. With a daily schedule and a deduplication rule that fires once per below-target run, this list grows slowly; filters over a short list are controls that exist to look complete. Grouping by age is in, because it costs nothing and answers "was there anything today".
- **Availability of the offer.** See above — it cannot be known without spending quota.
- **Re-sending or dismissing an alert.** A delivered push cannot be withdrawn, and re-sending would be a second path into a rule that is deliberately derived in one place.

## Capabilities

### New Capabilities

- `alert-history-view`: presenting the record of what was announced. Covers what an entry shows, how entries are grouped, what must not be claimed about delivery or availability, and how an alert whose threshold predates this change is presented.

### Modified Capabilities

- `alerting`: the alert record gains the threshold that triggered it. The capability currently defines when an alert is owed and that the record is written only after delivery succeeds; it does not say the record must be able to explain itself later.
- `data-persistence`: alert storage carries the triggering threshold alongside the price point, so the history does not depend on configuration that can change afterwards.

## Impact

**Schema** — `alerts` gains a nullable threshold amount and scope. Additive, one migration, no rewrite. Nullable because existing rows genuinely do not have the value and inventing one would be worse than admitting it.

**Code** — new `src/lib/view/alerts.ts` and `app/alarme/`; `src/lib/alert/run.ts` records the threshold it decided against; `src/components/shell/Sidebar.tsx` enables the entry.

**Reads only, apart from the new column.** No mutation, no Server Action, no quota. The screen cannot change anything, which is why it needs no confirmation dialogs and no undo.

**Verification** — the seed already writes one alert, so the screen has something to render from the first `pnpm db:seed`. What no test can settle stays where the others are: whether ntfy ever delivered anything is recorded in [docs/findings/ntfy-zustellung.md](docs/findings/ntfy-zustellung.md), and this screen is careful not to answer it.

**No API key required.**
