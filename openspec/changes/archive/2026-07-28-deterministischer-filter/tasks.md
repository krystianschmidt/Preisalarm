> **No API keys and no SerpApi quota are required for any task in this change.** The filter is a pure function tested against a hand-written corpus.
>
> **Standing limitation:** no live SerpApi response has been captured, so nothing here is verified against real merchant titles. Record that alongside the same gap in `offer-search` rather than letting green tests imply more than they prove.

## 1. Verdict and reason types

- [x] 1.1 Define the verdict union in `src/lib/match/filter.ts`: `accept`, `reject`, `uncertain`, each carrying its reason
- [x] 1.2 Define structured reasons — which rule decided, and what it was looking for — rather than pre-formatted strings, so the same value can serve a log line, a German review question, and a future rule-learning step
- [x] 1.3 Name the rules explicitly (`required-tokens`, `brand`, `condition`, `price`, `not-discriminating`, `unresolved-unit`) so a consumer can branch on them
- [x] 1.4 Make `classifyOffer(spec, offer, resolution)` pure — no database, no clock, no network

## 2. Price-independent rules

- [x] 2.1 Implement the required-token rule: every token in `matchRules.mustInclude` must appear in the title, case-insensitively, as a substring
- [x] 2.2 Report the first missing token in the reason
- [x] 2.3 Implement the brand rule: reject when `mustMatchBrand` is set, the allowlist is non-empty, and no allowed brand appears in the title
- [x] 2.4 Ensure an empty allowlist means "any brand", never "no brand"
- [x] 2.5 Ensure the brand rule is inert when `mustMatchBrand` is false
- [x] 2.6 Implement the condition rule rejecting only on explicit evidence — an unstated condition must not be rejected
- [x] 2.7 Ensure a specification accepting any condition never rejects on this rule

## 3. Price plausibility

- [x] 3.1 Compute the comparison value via `comparisonValue()` so the check uses the threshold's basis, never the raw offer price
- [x] 3.2 Reject only clear outliers, with an asymmetric band: tight below the target (wrong product, or a single item priced as a set), wide above it (a premium brand may legitimately cost several times a budget target)
- [x] 3.3 Put the band multipliers in named constants, so tightening them later is one line plus a test
- [x] 3.4 Do not filter on price at all when the specification carries no threshold
- [x] 3.5 Do not reject merely for exceeding the target — that is the alerting layer's decision, and rejecting would erase the history that shows a price approaching the target

## 4. Unresolved price units

- [x] 4.1 Return `uncertain` when the unit resolution is unknown and every price-independent rule passed
- [x] 4.2 Still return `reject` when a price-independent rule failed, even if the unit is unresolved — a wrong product stays wrong regardless of what its price covers
- [x] 4.3 Return `uncertain` for an offer with no price at all, never `reject`
- [x] 4.4 Make the unresolved-unit reason quotable in a review question without further interpretation

## 5. Bias toward escalation

- [x] 5.1 Return `uncertain` when the specification has no required tokens and does not demand a brand match, even if every other rule passed
- [x] 5.2 Return `accept` when at least one discriminating rule exists and all rules pass
- [x] 5.3 Word that reason so it points at the specification being too loose, not at the offer being suspicious

## 6. Rule precedence

- [x] 6.1 Evaluate rules in the fixed order: required tokens, brand, condition, price, discriminability
- [x] 6.2 Report the first failure rather than an arbitrary one, so the explanation is stable across runs
- [x] 6.3 Test that an offer failing two rules reports the same reason on every run

## 7. Offer corpus

- [x] 7.1 Build `fixtures/offers/` with hand-written offers, clearly marked synthetic and kept separate from real captures
- [x] 7.2 Include adjacent-size near-misses — `205/60 R16` and `205/55 R17` against a `205/55 R16` specification — because that is where a careless substring rule fails
- [x] 7.3 Include wrong-season offers, rims listed under tyre-like titles, and accessories such as valve caps at a few euros — **the wrong-season case is recorded as ACCEPTED, a known limit: no rule reads `requiredAttributes`. Raised as an open question in design.md**
- [x] 7.4 Include the same product from merchants formatting titles differently, including `205/55R16` without a space
- [x] 7.5 Include a competitor mention (`passend für Continental-Felgen`) as a known false-rejection case, marked as such
- [x] 7.6 Include a concrete-product case as well, so the corpus is not only tyres

## 8. Tests

- [x] 8.1 Table-driven tests across the corpus asserting verdict and rule for each entry
- [x] 8.2 Test the clear-match and clear-mismatch scenarios from the spec verbatim
- [x] 8.3 Test that classification is repeatable — same input, same verdict and reason
- [x] 8.4 Test that no network request occurs during classification
- [x] 8.5 Test tokens in reverse order and mixed case
- [x] 8.6 Test brand inside, outside, not demanded, and empty allowlist
- [x] 8.7 Test condition: used against new-only, unstated, and any-condition
- [x] 8.8 Test price: implausibly cheap rejected, above-target not rejected, basis respected (118 € per item against a 480 € total target evaluates 472 €), no threshold means no price filtering
- [x] 8.9 Test unresolved unit with a matching title, with a failed title rule, and with no price at all
- [x] 8.10 Test the discriminability rule in both directions
- [x] 8.11 Test that every verdict carries a reason and that `accept` records the rules applied

## 9. Close out

- [x] 9.1 Confirm `pnpm test` and `pnpm typecheck` pass with no live network access
- [x] 9.2 Update `CLAUDE.md`: the filter exists, `uncertain` is an escalation path and not a reject, and the reason is structured for later reuse
- [x] 9.3 Record the standing limitation in `docs/findings/serpapi-response.md`: the filter is unverified against real titles, and the first captured fixture should be replayed through it
- [x] 9.4 Run `openspec validate deterministischer-filter --type change --strict` and resolve any findings
