# price-unit-resolution

## Purpose

Determining what quantity an offer's price actually covers, and normalizing offers so a price can be meaningfully compared against a user's threshold. Covers bundle-count detection from offer titles, the accept/unknown verdict, evidence and confidence reporting, and the per-unit / per-bundle normalization contract.

This exists because a listing may quote a price per item or per bundle, signalled only by inconsistent prose in the title. Comparing a per-tyre price against a per-set threshold is a 4× error in the direction that fires false alerts — the product's most user-visible failure mode.

## Requirements

### Requirement: Bundle count detection from offer titles

The system SHALL determine how many items an offer's price covers by examining the offer title for explicit bundle markers, using deterministic pattern matching with no model involvement.

Detection MUST recognise the German and international bundle phrasings observed in the recorded response fixture, at minimum: a leading or trailing multiplier (`4x`, `4 x`, `x4`), an explicit piece count (`4 Stück`, `4 Stk`, `4er`), and set vocabulary (`Satz`, `Set`, `Komplettsatz`). Matching MUST be case-insensitive.

When several markers appear in one title, detection MUST NOT pick arbitrarily. Markers that agree on a count resolve to that count; markers that disagree MUST produce the unknown verdict.

#### Scenario: Leading multiplier marker

- **WHEN** an offer titled `4x Continental TS860 205/55 R16 91H` is resolved
- **THEN** the resolved bundle count is 4

#### Scenario: Explicit piece count marker

- **WHEN** an offer titled `Continental TS860 205/55 R16 (4 Stück)` is resolved
- **THEN** the resolved bundle count is 4

#### Scenario: Set vocabulary without a number

- **WHEN** an offer titled `Continental TS860 205/55 R16 Satz` is resolved for a specification whose desired quantity is 4
- **THEN** the resolved bundle count is 4, taken from the desired quantity

#### Scenario: Conflicting markers in one title

- **WHEN** an offer title contains both `2x` and `4 Stück`
- **THEN** the verdict is unknown
- **AND** no count is reported

#### Scenario: Marker matching is case-insensitive

- **WHEN** an offer titled `4X CONTINENTAL TS860 205/55 R16` is resolved
- **THEN** the resolved bundle count is 4

### Requirement: Absent marker resolves by bundling plausibility

The system SHALL treat a title with no bundle marker differently depending on whether bundle pricing is plausible for the tracked specification, because silence means "single item" for a pair of headphones and means nothing at all for tyres.

When the specification's desired quantity is 1, an absent marker MUST resolve to a bundle count of 1. When the desired quantity is greater than 1, an absent marker MUST produce the unknown verdict — the system MUST NOT assume the price is per item.

#### Scenario: Single-quantity specification, no marker

- **WHEN** an offer titled `Sony WH-1000XM5 Kopfhörer schwarz` is resolved for a specification with desired quantity 1
- **THEN** the resolved bundle count is 1

#### Scenario: Multi-quantity specification, no marker

- **WHEN** an offer titled `Continental TS860 205/55 R16 91H` is resolved for a specification with desired quantity 4
- **THEN** the verdict is unknown
- **AND** the reported reason identifies the absent bundle marker

### Requirement: Explicit unknown verdict

The system SHALL return one of exactly two verdicts for every offer: resolved, carrying a positive integer bundle count, or unknown, carrying no count.

The unknown verdict MUST NOT be collapsed into a default count by this capability or by any consumer. Consumers MUST treat unknown as ambiguity to escalate — matching the project invariant that doubt is surfaced rather than decided silently.

#### Scenario: Unknown verdict carries no count

- **WHEN** resolution yields the unknown verdict
- **THEN** the result exposes no bundle count, per-unit price, or per-bundle price
- **AND** attempting to read a normalized price from that result is a programming error rather than a silent fallback

#### Scenario: Resolved verdict carries a positive count

- **WHEN** resolution yields the resolved verdict
- **THEN** the reported bundle count is an integer greater than zero

### Requirement: Evidence and confidence reporting

The system SHALL report, for every resolution, the evidence that produced it, so that an alert can be explained after the fact and so review questions can quote the reason.

A resolved result MUST identify which marker text in the title drove the decision, or record that the count came from bundling-implausibility. An unknown result MUST record why resolution failed. Every result MUST carry a confidence level distinguishing an explicit numeric marker from a weaker inference.

#### Scenario: Explicit marker reported as evidence

- **WHEN** an offer titled `4x Continental TS860 205/55 R16` resolves to count 4
- **THEN** the result records the matched marker text `4x`
- **AND** reports the confidence level associated with an explicit numeric marker

#### Scenario: Set vocabulary reported as weaker evidence

- **WHEN** an offer titled `Continental TS860 205/55 R16 Satz` resolves to the desired quantity
- **THEN** the result records that the count was inferred from set vocabulary rather than an explicit number
- **AND** reports a lower confidence level than an explicit numeric marker

#### Scenario: Failure reason reported for unknown

- **WHEN** resolution yields the unknown verdict
- **THEN** the result records a reason identifying whether markers conflicted or were absent

### Requirement: Per-unit price normalization

The system SHALL normalize a resolved offer to a per-unit price so that offers quoting different bundle sizes are directly comparable.

The per-unit price MUST be the offer price divided by the resolved bundle count. Normalization MUST be attempted only for offers with a non-null price and a resolved verdict; an offer with a null price MUST yield the unknown verdict regardless of its title.

Normalized values MUST retain full precision internally; rounding is a presentation concern and MUST NOT be applied at this layer.

#### Scenario: Bundle price normalized to per-unit

- **WHEN** an offer priced at 498 € resolves to a bundle count of 4
- **THEN** the per-unit price is 124.50 €

#### Scenario: Single-item price normalized

- **WHEN** an offer priced at 268.99 € resolves to a bundle count of 1
- **THEN** the per-unit price is 268.99 €

#### Scenario: Offer without a price

- **WHEN** an offer carries a null price
- **THEN** the verdict is unknown regardless of any bundle marker in its title

### Requirement: Threshold comparison basis

The system SHALL define exactly one rule for comparing a normalized offer against a specification's price threshold, resolving the ambiguity left open by the implementation plan's filter sketch.

When the threshold scope is per-unit, the comparison value MUST be the per-unit price. When the threshold scope is total, the comparison value MUST be the per-unit price multiplied by the specification's desired quantity — **not** the raw offer price, which may cover a different bundle size than the user wants.

An offer with the unknown verdict MUST NOT be compared against a threshold at all.

#### Scenario: Total-scope threshold against a matching bundle

- **WHEN** an offer priced at 498 € resolves to a bundle count of 4 and the specification wants 4 items with a total-scope threshold of 480 €
- **THEN** the comparison value is 498 € and the threshold is not met

#### Scenario: Total-scope threshold against a single-item offer

- **WHEN** an offer priced at 118 € resolves to a bundle count of 1 and the specification wants 4 items with a total-scope threshold of 480 €
- **THEN** the comparison value is 472 € and the threshold is met

#### Scenario: Total-scope threshold against a mismatched bundle

- **WHEN** an offer priced at 240 € resolves to a bundle count of 2 and the specification wants 4 items with a total-scope threshold of 480 €
- **THEN** the comparison value is 480 € and the threshold is met

#### Scenario: Per-unit threshold

- **WHEN** an offer priced at 498 € resolves to a bundle count of 4 and the specification has a per-unit threshold of 120 €
- **THEN** the comparison value is 124.50 € and the threshold is not met

#### Scenario: Unknown verdict is never compared

- **WHEN** an offer resolves to the unknown verdict and the specification carries a threshold
- **THEN** no threshold comparison is performed and no alert-eligible result is produced

### Requirement: Bundle size differing from desired quantity is recorded

The system SHALL record when a resolved offer's bundle count differs from the specification's desired quantity, so downstream surfaces can tell the user what they would actually be buying.

Such an offer MUST remain eligible for comparison — normalization already makes it comparable — but the mismatch MUST be exposed on the result rather than discarded.

#### Scenario: Offer bundles fewer items than desired

- **WHEN** an offer resolves to a bundle count of 2 for a specification with desired quantity 4
- **THEN** the result exposes the bundle count alongside the desired quantity
- **AND** the offer remains eligible for threshold comparison

#### Scenario: Offer bundle matches desired quantity

- **WHEN** an offer resolves to a bundle count of 4 for a specification with desired quantity 4
- **THEN** the result records no mismatch
