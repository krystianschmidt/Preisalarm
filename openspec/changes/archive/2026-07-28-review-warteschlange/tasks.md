> **No API key needed, for anything in this change.** The queue is fed by the deterministic filter, and `pnpm db:seed` can produce review items to work against.
>
> **The change is only worth building if answers stick.** A screen that resolves an item without stopping the question returning makes the queue worse: the user does the work daily and the queue refills nightly. Group 4 is the part that must not be cut.

## 1. Schema and storage

- [x] 1.1 Add `reason_rule`, `reason_detail`, `decision` and `decided_at` to `review_items` in `src/db/schema.ts`; `decision` null while open
- [x] 1.2 Add nullable `bundle_count` to `matches`, for a unit the user supplied rather than one the resolver derived
- [x] 1.3 Run `pnpm db:generate` and `pnpm db:migrate`; both processes read these tables, so restart anything running
- [x] 1.4 Confirm the cascade test still covers review items after the column change — deleting a product must still take its answers with it
- [x] 1.5 Extend `pnpm db:seed` with open review items covering all three uncertain reasons, so the screen has something to render

## 2. The structured reason

- [x] 2.1 Store the classification's `UncertainReason` with the review item, alongside the German question text — keep both, and do not regenerate the question at read time
- [x] 2.2 Keep `describeClassification` as the single source of the question's wording
- [x] 2.3 Test that the stored reason is the actual one from the classification, not a fixed value — this is the defect shape the audit already found once in `detail.ts`
- [x] 2.4 Handle an item stored before this change: no structured reason, still readable and answerable as an ordinary question

## 3. Answering

- [x] 3.1 Add `resolveReviewItem` to `src/db/mutations.ts`, returning a result rather than throwing, like every existing mutation
- [x] 3.2 Confirming writes a price point for the candidate and an `accepted` match
- [x] 3.3 Confirming an offer whose unit is unknown requires the bundle count from the user; without it, write nothing
- [x] 3.4 Store a user-supplied bundle count on the match, so a later run measures the same offer the same way
- [x] 3.5 Rejecting writes a `rejected` match and no price point
- [x] 3.6 Record the decision and its timestamp on the review item and set it resolved
- [x] 3.7 Do all of it in one transaction — a spec holding a learned rule whose price point is missing is invisible afterwards
- [x] 3.8 Do **not** send an alert; the next run evaluates the resulting price point
- [x] 3.9 Test each answer path, including that a failure part-way writes nothing

## 4. Making the answer stick

- [x] 4.1 Consult `matches` for the offer URL in `handleOffer` **before** classifying, and skip an offer already decided
- [x] 4.2 A previously confirmed offer records a price point on later runs — suppressing the question must not also drop the measurement, or answering would create a gap in the history
- [x] 4.3 A previously rejected offer produces no price point, no match write and no review item
- [x] 4.4 Verify `upsertMatch` still leaves an existing decision intact — it was written for exactly this and has never been exercised with `rejected`
- [x] 4.5 Test the full loop: uncertain offer → review item → answer → same offer in a second run → no second question

## 5. Learning a rule

- [x] 5.1 Add `amendMatchRules` to `src/lib/spec.ts` next to `amendThreshold`, amending an existing spec and never rebuilding one
- [x] 5.2 Support removing a rule as well as adding one, because undo needs it
- [x] 5.3 Adding a rule the spec already has must not duplicate it
- [x] 5.4 Wire it into the answer as an opt-in, not the default
- [x] 5.5 Test that `searchQueries`, the attribute maps, the brand allowlist and the threshold all survive an amendment
- [x] 5.6 Do not recompute existing price points against a new rule — history records what was measured, not what today's rules think of it

## 6. Undo

- [x] 6.1 Add reversal: reopen the item, delete the price point the answer wrote, remove the match decision, remove any learned rule
- [x] 6.2 One transaction, same reasoning as 3.7 — a partial reversal leaves a rule the user withdrew still deciding offers
- [x] 6.3 Keep reversal available for as long as the answer stands, not only in the toast — a rejected offer appears on no other screen
- [x] 6.4 Test that reversal leaves the product exactly as it was before the answer

## 7. The screen

- [x] 7.1 Add `src/lib/view/review.ts` building the view model server-side; components render prepared data
- [x] 7.2 Add `app/review/page.tsx` with `runtime = "nodejs"` and `dynamic = "force-dynamic"`
- [x] 7.3 Show product, offer title unaltered, merchant, and the price **as published** — no per-unit conversion, no delta against the target, because the unit is often the thing in doubt
- [x] 7.4 Show the question, and a Soll/Ist comparison of the spec's attributes against the candidate
- [x] 7.5 Actions per the UI spec: „Passt – akzeptieren", „Passt nicht – verwerfen", „Spec anpassen"
- [x] 7.6 Offer „Immer ähnliche akzeptieren" only where a rule can actually be derived from the answer
- [x] 7.7 Ask for the bundle count where the unit is unknown, and do not let the item be confirmed without it
- [x] 7.8 Empty state „Alles geprüft" — a state, not an empty list
- [x] 7.9 Undo toast after an answer; no confirmation dialog, because the action is reversible
- [x] 7.10 An answered view listing decisions, with reversal available there
- [x] 7.11 Do not call the reason "KI-Begründung" as the mockup does — there is no LLM in this path yet, and naming one would be fabricating system state

## 8. The under-specified product

- [x] 8.1 Group `not-discriminating` items by product into a single entry naming how many offers it covers
- [x] 8.2 Offer editing the product; do **not** offer confirm/reject for these
- [x] 8.3 List the affected offers as evidence, so a misclassified reason is still visible
- [x] 8.4 Test that several such offers of one product produce one entry, not several

## 9. Wiring it in

- [x] 9.1 Enable the sidebar's Review entry with its open-count badge; it is currently marked unavailable
- [x] 9.2 Point the dashboard's „Offene Reviews" KPI at `/review` instead of `/produkte?status=review`
- [x] 9.3 Check the dashboard's „Aufmerksamkeit nötig" section still agrees with the queue's contents

## 10. Close out

- [x] 10.1 Run `pnpm verify`
- [x] 10.2 Run `pnpm build` — the server/client boundary is not lint-enforced and surfaces here
- [x] 10.3 Seed, run `pnpm worker:once`, answer a question in the UI, run the worker again, and confirm the question does not return
- [x] 10.4 Record what that run showed in `docs/findings/`, including anything it contradicted
- [x] 10.5 Update `CLAUDE.md`: the review queue exists, answers are final, suppression rides on `matches`
- [x] 10.6 Run `openspec validate review-warteschlange --type change --strict`
