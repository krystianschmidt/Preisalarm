> **No API keys and no SerpApi quota are required for any task in this change.**
>
> **This change makes the filter stricter.** Offers that previously passed will now be rejected or escalated. That is the intended outcome, but it means "the filter started rejecting more" is not by itself evidence of a bug — the corpus is corrected in the same change so the new expectation is stated, not merely un-complained-about.

## 1. Matcher contract

- [x] 1.1 Add `src/lib/match/attributes.ts` with a matcher signature returning one of three outcomes: satisfied, contradicted, or not-stated
- [x] 1.2 Make the three outcomes explicit rather than boolean — "the title does not say" is the common case and must not collapse into "contradicted", or almost every offer would be rejected
- [x] 1.3 Export the set of keys the table covers, so the filter can tell "no matcher for this key" from "matcher says nothing"

## 2. The four matchers

- [x] 2.1 `size`: compare on a normalised form so `205/55 R16` matches `205/55R16`, with an explicit boundary check so `205/55 R160` does not
- [x] 2.2 `size`: return contradicted only when the title contains a *different* size, not when it contains none
- [x] 2.3 `season`: recognise winter as `Winterreifen`, `M+S`, `M&S`, `Alpin`, `WinterContact`, `UltraGrip`, `Blizzak`; summer as `Sommerreifen`, `PremiumContact`, `Primacy`; all-season as `Ganzjahres`, `AllSeason`, `Quatrac`, `CrossClimate`
- [x] 2.4 `season`: return not-stated for a title naming no season at all — an unrecognised winter line must not be rejected, only left unconfirmed
- [x] 2.5 `condition`: defer to the existing condition detection rather than reimplementing it
- [x] 2.6 `load_index`: match the two-digit index against the title, contradicted only on a clearly different index
- [x] 2.7 Keep the table at these four keys. Speculative matchers for unused keys are untested code that looks like coverage

## 3. The rule in the filter

- [x] 3.1 Add a required-attribute rule evaluated among the price-independent rules
- [x] 3.2 Add a `required-attributes` reject reason carrying the attribute key and the required value
- [x] 3.3 Add an `uncheckable-attribute` uncertain reason carrying the attribute key
- [x] 3.4 Evaluate contradictions across all attributes **before** escalating for an uncheckable one, so a wrong product is reported as wrong rather than as unanswerable
- [x] 3.5 Place the rule in the fixed precedence and record the resulting order in the module comment
- [x] 3.6 Add German prose for both new reasons in `describeClassification`, phrased so a review question can quote them directly

## 4. Discriminability

- [x] 4.1 Count required attributes in `isDiscriminating`
- [x] 4.2 Test that a specification with attributes but no tokens and no brand requirement now accepts rather than escalating
- [x] 4.3 Test that a specification with nothing at all still escalates

## 5. Corpus correction

- [x] 5.1 Change the summer-tyre entry in `fixtures/offers/tyre-offers.json` from `accept` to `reject` on the season attribute, and remove the KNOWN LIMIT note
- [x] 5.2 Fix the note's own error while there: it calls `season` an optional attribute; it is a required one
- [x] 5.3 Add a winter offer whose season is stated only as `M+S`, to cover synonym matching
- [x] 5.4 Add an all-season offer, which must be rejected against a winter specification
- [x] 5.5 Add an offer stating no season at all, which must **not** be rejected on that basis
- [x] 5.6 Add a `205/55 R160` case, so the size boundary check has something to fail against — **the case is ACCEPTED, not rejected, and recorded honestly: `mustInclude` contains `R16` and `R160` contains it as a substring, so the token rule cannot catch it; the size matcher then finds no parseable size and reports not-stated. The boundary itself is asserted at matcher level, where it can be**

## 6. Tests

- [x] 6.1 Table-driven matcher tests: satisfied, contradicted and not-stated for each of the four keys
- [x] 6.2 Test the spec's season scenarios: summer contradicts winter; `M+S` satisfies winter; silence does not reject
- [x] 6.3 Test size formatting: with space, without space, and the adjacent-size near-miss
- [x] 6.4 Test that an unknown attribute key escalates and names the attribute
- [x] 6.5 Test that a rule failure outranks an uncheckable attribute — reject, not uncertain
- [x] 6.6 Test that a contradicted attribute outranks an uncheckable one, and the reason names the contradicted attribute
- [x] 6.7 Test that every new reason produces distinct German prose
- [x] 6.8 Confirm the existing 50 filter tests still pass except the deliberately corrected corpus entry

## 7. Close out

- [x] 7.1 Run `pnpm verify`
- [x] 7.2 Run the app against the seeded database and confirm the winter-tyre product still shows its offers correctly — its specification carries `season: "winter"`, so this rule is live immediately
- [x] 7.3 Update `CLAUDE.md`: `requiredAttributes` is no longer decorative; an unmatched key escalates; the matcher table covers four keys
- [x] 7.4 Remove the now-obsolete "requiredAttributes is currently decorative" note from `CLAUDE.md` and from `docs/findings/audit-2026-07-28.md`, marking it resolved rather than deleting the record
- [x] 7.5 Add this rule to the list in `docs/findings/serpapi-response.md` of things the first real capture should be replayed against — every synonym here is invented
- [x] 7.6 Run `openspec validate pflichtattribute-im-matching --type change --strict`
