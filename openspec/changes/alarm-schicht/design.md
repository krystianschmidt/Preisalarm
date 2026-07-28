## Context

Everything needed to decide an alert already exists and none of it is wired together: `meetsSpecThreshold` compares on the right basis, `alerts_enabled` separates notifying from tracking, the `alerts` table records what was sent, and `hasAlertForPricePoint` can look it up.

One thing is missing entirely, and it is not code. The detail screen shows a checkbox reading *"Nur einmal alarmieren, bis der Preis wieder steigt"*, the concept names alert deduplication as a load-bearing invariant, and **nowhere is the rule defined**. `hasAlertForPricePoint` deduplicates per price point, which prevents alerting twice for one measurement but does nothing about alerting daily for the same standing offer — a new price point every day, each one individually un-alerted.

That gap is the substance of this change. The delivery is an HTTP POST.

## Goals / Non-Goals

**Goals:**

- A pure decision function: product, specification, price point, history in — verdict out.
- A deduplication rule that is defined, testable and survives a restart.
- Delivery that fails loudly and locally rather than aborting a run.
- A record written only after delivery, because the record is what causes future silence.
- One real notification, sent deliberately, to prove the path works.

**Non-Goals:**

- The pipeline. This change decides and delivers; nothing calls it on a schedule yet.
- The alarms history screen.
- E-mail, quiet hours, per-channel routing. The concept defers all three past the MVP.
- Retrying a failed delivery. A failure leaves the product eligible, so the next run retries naturally — a retry loop would add a second mechanism doing the same thing.

## Decisions

### Deduplication is state-derived, not stored as a flag

Eligibility is computed from the price history and the alert history, not from an `already_alerted` column.

```
  price points, newest first
       ▼
  ┌──────────────────────────────────────────────┐
  │  is the newest point at or below target?     │ no → not owed
  │                    ▼ yes                     │
  │  walk back until a point ABOVE target        │
  │                    ▼                         │
  │  was an alert sent for any point in that     │ yes → already
  │  unbroken below-target streak?               │       announced
  │                    ▼ no                      │
  │                  owed                        │
  └──────────────────────────────────────────────┘
```

*Why:* a flag has to be reset by something, and whatever resets it becomes a second place the rule lives. Deriving it means the rule exists once, in the function, and a restart cannot lose it. It also makes the requirement "survives a restart" true by construction rather than by discipline.

*Which invariant this protects:* alert dedup — named in the concept as a thing that must be checked before sending, or "a daily run spams the same offer".

*Cost:* the decision reads price history rather than one boolean. At a handful of products with daily measurements, irrelevant.

*Alternative considered:* an `alerted_at` timestamp on the product, cleared when the price rises. Rejected — the clearing is a write that has to happen on a run that is otherwise read-only for that product, and forgetting it silences the product forever.

### "The price rose above the target" is the reset, not a time window

*Why:* the alternative is a cooldown — silence for N hours. A cooldown either re-announces a standing offer after it expires, which is the noise being avoided, or suppresses a genuinely new drop that happens inside the window. The price crossing back above the target is the only event that means "the previous announcement is spent".

This is also exactly what the interface already promises. The checkbox says *until the price rises again*, and this change makes that sentence true rather than decorative.

### The decision is pure; delivery is separate

`decideAlert(...)` takes everything it needs and touches nothing. `sendNtfy(...)` does the I/O.

*Why:* the interesting logic is the dedup rule, and it should be testable without a network or a database. Splitting also means the pipeline can decide for many products and deliver for the few that need it, rather than interleaving I/O with judgement.

### The record is written after delivery, never before

*Why:* the record is what suppresses the next alert. Writing it first and then failing to deliver produces a product that believes it announced something the user never saw — and, because the price is still below target, it stays silent until the price rises and falls again. Silence caused by a failed send is the worst outcome available here.

*Cost:* the opposite ordering risks a delivered notification with no record, if the process dies between the two. That produces one duplicate announcement on the next run. A duplicate is recoverable; permanent silence is not.

### The ntfy topic is a secret

Treated like the SerpApi key: read from the environment, never logged, never in an error message.

*Why:* ntfy has no authentication by default. The topic *is* the access control. Anyone who learns it can subscribe and read every price alert — which reveals what the user is shopping for and when. That is not catastrophic, but it is personal, and the project already has the redaction habit from the search client.

### Failure is returned, not thrown

Delivery returns a result the caller renders or logs.

*Why:* the per-product isolation invariant. One unreachable server must not end a run for the other products, and a thrown error at the wrong level does exactly that. It matches the mutation layer's convention, established for the same reason.

## Risks / Trade-offs

**The dedup rule is only as good as the price history** → It assumes a price point exists for every measurement. If a run finds no offer at all, no point is written, and the streak is not broken even though the offer may have vanished. An offer that disappears and returns at the same price would not re-alert. Mitigation: accepted for now and recorded — the alternative is writing "no offer found" markers, which is a data-model change belonging with the pipeline.

**A crash between send and record duplicates one alert** → Deliberate, per the ordering decision. The alternative failure is permanent silence, which is worse. Worth stating so a duplicate is recognised as a known trade rather than a bug.

**ntfy delivery cannot be tested automatically** → The suite blocks all network access, so the send path is exercised only with an injected `fetch`. The real path is proven once, manually, by a script that sends an actual notification. That is a genuine limit: an automated run cannot tell whether ntfy still accepts the request shape.

**Topic leakage through an unexpected channel** → Redaction covers the code paths this change writes, but a topic in a URL could surface in a stack trace from a dependency. Mitigation: the topic is never placed in a URL that is logged; the request is built at the call site and the URL is not stored.

**Alert fatigue is not solved by dedup alone** → Twelve products all crossing their targets in one run produce twelve notifications. The concept mentions quiet hours; neither that nor batching is in scope, and this change does not pretend otherwise.

**No live verification of the message shape** → Whether the title, priority and tag headers render usefully on a phone can only be judged by looking at one. The manual script exists for that, and the task list says to actually look rather than to assume a 200 means it looked right.

## Migration Plan

Additive: two modules, two environment variables, no schema change. The `alerts` table already exists and is already covered by the persistence spec.

`NTFY_TOPIC` and `NTFY_SERVER` go into `.env.example` with no values. Without a topic, the decision still works and delivery reports a configuration error — nothing else breaks.

Rollback is deleting the two modules; nothing else depends on them yet.

## Open Questions

- **Should a vanished offer break the below-target streak?** Today the streak only breaks on a recorded point above the target. An offer that disappears entirely leaves the streak intact, so its return at the same price is not re-announced. Fixing it needs a "run happened, found nothing" record, which belongs with the pipeline.
- **What priority and tags should the notification carry?** ntfy supports both, and the design documents suggest high priority with a celebratory tag. Whether every alert deserves high priority is a judgement best made after seeing a few on a phone.
- **Should dedup be per product or per offer URL?** Per product is implemented here, matching the interface's promise. Per URL would allow announcing a *different* merchant undercutting the target while staying quiet about the known one — arguably more useful, definitely more notifications. Revisit once real data shows how often several merchants sit below the target at once.
