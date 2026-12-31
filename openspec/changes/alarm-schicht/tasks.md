> **No SerpApi key and no LLM key required.** ntfy needs a self-chosen topic, not an account — which is what makes this the last part of the system that can be verified end to end for real.
>
> **The topic is a secret.** ntfy has no authentication by default: whoever knows the topic can read every alert. Treat it like the SerpApi key — `.env` only, never logged, never in an error message.

## 1. Environment

- [x] 1.1 Add `NTFY_TOPIC` and `NTFY_SERVER=https://ntfy.sh` to `.env.example`, with no value for the topic
- [x] 1.2 Note in `.env.example` that the topic should be hard to guess (e.g. `preisalarm-<random>`) because it is the only access control
- [x] 1.3 Confirm `.env` is still gitignored

## 2. The decision — pure, no I/O

- [x] 2.1 Add `src/lib/alert/decide.ts` taking the product row, the parsed specification, the newest price point and the price/alert history; returning owed or not-owed with a reason
- [x] 2.2 Touch nothing external: no database call, no clock, no network. The caller supplies history
- [x] 2.3 Compare via the threshold's own basis, reusing `meetsSpecThreshold` rather than reimplementing the comparison
- [x] 2.4 Return not-owed for a price point with no recorded bundle count — an uninterpretable price cannot meet a target
- [x] 2.5 Suppress for a paused product **unconditionally**, before any other check — pausing is the only complete brake the system has
- [x] 2.6 Suppress when `alerts_enabled` is false, without affecting whether the price point is recorded
- [x] 2.7 Suppress when the specification carries no threshold
- [x] 2.8 Make the not-owed reason structured, so a log line can say which rule declined

## 3. The deduplication rule

- [x] 3.1 Implement eligibility by walking price history backwards from the newest point to the first point **above** the threshold — that streak is the current below-target run
- [x] 3.2 Report already-announced when any alert exists for a price point inside that streak
- [x] 3.3 Derive this from stored data only — no flag, no in-memory state. A flag needs something to reset it, and that becomes a second place the rule lives
- [x] 3.4 Test: a second run at the same good price stays silent
- [x] 3.5 Test: price rises above target, falls again, and an alert is owed once more
- [x] 3.6 Test: price improves further while still below target — still silent, because the announcement is not spent
- [x] 3.7 Test: the same conclusion is reached in a fresh call with no prior state
- [x] 3.8 Test: a single price point never yields two alerts

## 4. Delivery

- [x] 4.1 Add `src/lib/notify/ntfy.ts` posting to `<server>/<topic>` with title, priority and tag headers and a body carrying price, unit, merchant and offer link
- [x] 4.2 Take an injected `fetch`, so the suite continues to make no live requests
- [x] 4.3 Read the topic from the environment and raise a configuration error naming the variable when it is missing, **before** any request
- [x] 4.4 Ensure the topic never reaches a log line, a thrown message or a returned error — same treatment as the SerpApi key
- [x] 4.5 Return failure as a result rather than throwing, so one unreachable server cannot end a run for the other products
- [x] 4.6 Carry the HTTP status on a provider rejection

## 5. Recording

- [x] 5.1 Write the alert record **only after** delivery succeeds
- [x] 5.2 Write nothing on failure, so the product stays eligible and the next run retries naturally
- [x] 5.3 Do not add a retry loop — eligibility already produces the retry, and a second mechanism doing the same thing is how they drift apart
- [x] 5.4 Test that a failed delivery leaves no record and leaves the product eligible
- [x] 5.5 Test that a recorded alert is what makes the next decision decline

## 6. Tests

- [x] 6.1 Threshold scenarios from the spec verbatim: 472 € owed against a 480 € target; one item at 118 € scaled to 472 €; two items at 240 € evaluated as 480 €, not 240 €
- [x] 6.2 Test that a price point with no bundle count never triggers an alert
- [x] 6.3 Test each suppression rule, including a paused product whose notification is still enabled — pausing wins
- [x] 6.4 Test that disabling notification does not stop the price point being recorded
- [x] 6.5 Test delivery: request shape, missing topic, non-success status, unreachable server
- [x] 6.6 Test that no error message or result contains the topic
- [x] 6.7 Confirm the suite still makes zero live requests

## 7. Prove the path for real

- [x] 7.1 Add `scripts/send-test-alert.ts`, invoked deliberately, sending one real notification
- [x] 7.2 Run it against a real topic and **look at the phone** — a 200 proves the request was accepted, not that the message is readable. Done on 2026-12-31: the test notification arrived
- [ ] 7.3 **OPEN — only the arrival was confirmed.** Record what the notification actually looked like, and adjust title, priority or tags if it reads badly
- [x] 7.4 Note in the findings that automated tests cannot cover this: the suite blocks the network, so only a manual run proves ntfy still accepts the request shape

## 8. Close out

- [x] 8.1 Run `pnpm verify`
- [x] 8.2 Update `CLAUDE.md`: the alerting layer exists, the dedup rule and its reset condition, the record-after-delivery ordering, and that the ntfy topic is a secret
- [x] 8.3 Record in `docs/system-changes.md` if anything was installed or configured outside the project
- [x] 8.4 Run `openspec validate alarm-schicht --type change --strict`
