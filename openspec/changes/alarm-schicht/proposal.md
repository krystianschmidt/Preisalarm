## Why

The product's whole purpose is to tell you when something got cheap enough. Everything needed to decide that exists — a threshold on the specification, a comparison basis that respects per-item versus per-set, an `alerts_enabled` flag, an `alerts` table, and a `hasAlertForPricePoint` lookup. Nothing connects them. The tool can currently determine that a price target has been reached and then does nothing about it.

There is a second reason to build this now rather than after the pipeline. **ntfy needs no account** — a self-chosen topic and the app on a phone is the whole setup. That makes alerting the last remaining part of this system that can be verified end to end for real, against a live service, without an API key. Every other outstanding piece is either blocked on a key or testable only against invented data. Building it now means the delivery path is proven before the pipeline starts depending on it.

The failure this prevents is the one the concept warns about explicitly: **a daily run that re-announces the same offer every day**. Without deduplication the tool becomes a notification the user turns off, which costs more than never having built it.

## What Changes

- Add an alerting decision: given a product and a newly recorded price point, decide whether an alert is owed.
- Enforce the suppression rules already established but never applied: a paused product never alerts, `alerts_enabled` gates notification independently of tracking, and a product without a threshold never alerts.
- Compare on the threshold's own basis via the existing resolution, never on a raw offer price — the same trap the rest of the system already guards against.
- **Define the deduplication rule**, which the interface promises ("Nur einmal alarmieren, bis der Preis wieder steigt") and nothing specifies. Decide what "the same alert" means and when the tool is allowed to speak again.
- Add the ntfy sender: an HTTP POST carrying title, priority and body, with the offer link.
- Record every sent alert before considering it delivered, so a crash cannot produce an announcement that no longer exists in the history.
- Handle delivery failure explicitly — an unreachable ntfy server must not abort a run or silently swallow the alert.
- Add `NTFY_TOPIC` and `NTFY_SERVER` to the environment, with the topic treated as a secret: anyone who knows it can read the notifications.

Not in scope: the pipeline that produces price points, the alarms history screen, e-mail delivery, and quiet hours. This change decides and delivers; scheduling comes with the worker.

## Capabilities

### New Capabilities

- `alerting`: Deciding whether a recorded price warrants notifying the user, and delivering that notification. Covers the threshold decision and its basis, the suppression rules, the deduplication rule and its reset condition, the delivery contract, failure handling, and the record kept of what was sent.

### Modified Capabilities

None. `data-persistence` already specifies the alerts table and the prior-alert lookup; this change is the first consumer of both.

## Impact

- **New code**: `src/lib/notify/ntfy.ts` for delivery and `src/lib/alert/decide.ts` for the decision, kept separate so the decision is testable without a network.
- **New environment**: `NTFY_TOPIC` and `NTFY_SERVER`. The topic is effectively a shared secret — ntfy has no authentication by default, so anyone who knows the topic can subscribe to your price alerts. It belongs in `.env`, never in a commit, and the value must not appear in logs or error messages.
- **New dependencies**: none. ntfy is an HTTP POST.
- **Existing code**: none changed. `meetsSpecThreshold` and `hasAlertForPricePoint` are consumed as they are.
- **Testing**: the decision is pure and fully unit-testable; the sender takes an injected `fetch`, so the suite continues to make no live requests. A manual, deliberately invoked script sends one real notification — the only way to prove the delivery path actually works.
- **Downstream**: the pipeline will call the decision after writing each price point. The suppression and dedup rules are what let it run daily without becoming noise.
- **No API keys and no SerpApi quota required.** ntfy needs a topic, not an account.
