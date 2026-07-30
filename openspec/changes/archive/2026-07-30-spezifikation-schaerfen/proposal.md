## Why

The review queue asks a question the interface cannot answer.

When a specification names neither required attributes nor allowed brands, the deterministic filter can decide nothing and every candidate comes back `not-discriminating`. The queue does the right thing with that: it refuses to ask per offer, collapses the offers into one entry per product, and offers the only action that could help — „Produkt bearbeiten". That button leads to the detail screen, where the editable surface is the price threshold and the alerting switch.

So the entry cannot be resolved. It stays open through every run, the dashboard's „Offene Reviews" never reaches zero, and the count that is supposed to mean „something needs you" comes to mean „something is stuck". Worse, the underlying product keeps consuming search quota every night to produce offers that can only be filed as unanswerable.

This also leaves the project's second invariant half-honoured. „On doubt, ask — never decide silently" is built. The rest of it — „ideally a user's answer amends the specification permanently, so the same case is decided deterministically next time" — works for a single token learned from one offer (`amendMatchRules`) and for nothing else. A product that was defined too vaguely can never be sharpened.

## What Changes

- **The specification becomes editable beyond the threshold**: required attributes, brand allowlist, quantity, condition, search queries and the `mustInclude` tokens. Title and category too; type stays fixed.
- **Editing goes through amendment, never reconstruction.** A new `amendSpec` alongside `amendThreshold` and `amendMatchRules`, applying a partial change to the parsed specification so no field that the form does not show can be dropped.
- **The same guard as the definition chat applies to hand-typed input.** A required-attribute key with no matcher escalates *every* offer for that product to `uncertain` forever, and no review answer can help. `guardProducedSpec` already refuses that from the model; the edit path must refuse it from a person, naming the key.
- **BREAKING for stored decisions: sharpening a specification invalidates the match decisions made under the old one.** `handleOffer` consults `findDecidedMatch` before classifying, so an offer accepted while the specification was vague keeps being accepted no matter what is added afterwards. Without this, the edit would appear to work and change nothing — the most expensive failure available here, because it is invisible.
- **The specification question is closed by the edit that answers it** — with `decision: "spec-amended"`, a value the schema has carried since the review queue was built and that nothing has ever written. Only when the amended specification actually discriminates, and only for that question: an edit does not answer a question about an individual offer.
- **The threshold edit moves into the same path.** Two write paths into one document is how the two drift.
- The quantity edit must carry the threshold's basis with it: changing a set of four to a set of two while `scope: "total"` silently changes what the target means.

## Capabilities

### New Capabilities

- `spec-amendment`: how a stored specification is changed — what may be amended, what amendment must preserve, what is rejected rather than repaired, and what a change to the specification invalidates downstream.

### Modified Capabilities

- `product-mutation`: gains editing of the specification itself; the existing threshold requirement folds into it, and „amend, never reconstruct" is stated as a requirement rather than living only in a code comment.
- `review-queue`: the specification question becomes answerable. Requires that amending a product reopens its open review items rather than resolving them, and that the queue's action leads somewhere the question can actually be settled.
- `search-pipeline`: a recorded match decision MUST NOT outlive the specification it was made under. The pipeline's „an answered question stays answered" rule needs the qualifier „until the question changes".
- `product-detail-view`: the specification is currently rendered read-only and omits search queries and match tokens entirely. It becomes the editing surface, which means it must first show what there is to edit.
- `product-spec`: `requiredAttributes` keys are constrained to those the matcher table can check — stated once for both the chat and the edit path.

## Impact

- `src/lib/spec.ts` — `amendSpec`; `amendThreshold` becomes a special case of it.
- `src/lib/llm/guard.ts` — the attribute-key check is needed outside the chat; it moves or is re-exported so there is one rule, not two.
- `src/db/mutations.ts` — `updateSpec`, transactional like `updateThreshold` (spec_json plus the lifted threshold columns), plus invalidation of the product's match decisions and reopening of its review items in the same transaction.
- `app/produkte/actions.ts`, `app/produkte/[id]/` — the editing surface and its Server Action.
- `src/lib/view/detail.ts` — must expose search queries and `mustInclude`, which it currently drops.
- `src/lib/pipeline/run.ts` — unchanged in logic, but its dependence on `matches.decision` is what makes invalidation mandatory; `pnpm review:check` should be extended to prove the invalidation, since it already proves the opposite property.
- No new dependency, no API key, no search quota. This change is testable end to end offline.
