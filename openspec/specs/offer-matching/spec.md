# offer-matching

## Purpose

Deciding whether a found offer satisfies a tracked specification. Covers the three-verdict contract, the deterministic rules applied and their precedence, the explanation attached to each verdict, the handling of offers whose price unit is unresolved, and the deliberate bias toward escalation over silent acceptance.

This is where *determinism first, LLM only on ambiguity* becomes concrete. The filter runs on every offer of every product on every run, so a model here would be unaffordable, slow, and — worst — unable to explain why an offer was accepted. `uncertain` is what hands the hard cases to the model instead.

It also carries the invariant that doubt is surfaced rather than decided: a specification too loose to discriminate escalates rather than accepting everything. Price points feed the chart, the KPI row and the alert alike, so one wrong match damages all three at once.

## Requirements

### Requirement: Three-verdict classification

The system SHALL classify every offer against a specification as exactly one of three verdicts: `accept`, `reject`, or `uncertain`.

Classification MUST be deterministic — the same offer and specification always produce the same verdict — and MUST involve no model call. `uncertain` is a first-class outcome meaning "a human or a model must decide", not a synonym for rejection.

#### Scenario: Clear match accepted

- **WHEN** an offer titled `4x Continental TS860 205/55 R16 91H` at 498 € is classified against a winter-tyre specification requiring `205/55` and `R16` with Continental in its brand allowlist
- **THEN** the verdict is `accept`

#### Scenario: Clear mismatch rejected

- **WHEN** an offer titled `Continental TS860 195/65 R15 91H` is classified against a specification requiring `205/55` and `R16`
- **THEN** the verdict is `reject`

#### Scenario: Classification is repeatable

- **WHEN** the same offer is classified against the same specification twice
- **THEN** both runs produce the same verdict and the same reason

#### Scenario: No model is consulted

- **WHEN** any offer is classified
- **THEN** no network request and no model call occurs

### Requirement: Required title tokens

The system SHALL reject an offer whose title does not contain every token the specification's match rules require.

Matching MUST be case-insensitive. Tokens are matched as substrings of the title, because the tokens themselves are technical fragments such as `205/55` rather than words.

#### Scenario: Missing required token

- **WHEN** a specification requires the tokens `205/55` and `R16` and an offer title contains only `205/55`
- **THEN** the verdict is `reject`
- **AND** the reason identifies the missing token

#### Scenario: Tokens present in any order

- **WHEN** a specification requires `205/55` and `R16` and an offer title contains both in the reverse order
- **THEN** the token rule does not reject the offer

#### Scenario: Case-insensitive matching

- **WHEN** a specification requires `R16` and an offer title contains `r16`
- **THEN** the token rule does not reject the offer

### Requirement: Brand allowlist

The system SHALL reject an offer whose title names none of the specification's allowed brands, when the specification demands a brand match.

When the specification does not demand a brand match, or its allowlist is empty, the brand rule MUST NOT reject anything — an empty allowlist means every brand is acceptable, not that none is.

#### Scenario: Brand outside the allowlist

- **WHEN** a specification demands a brand match with Continental, Michelin and Goodyear allowed, and an offer titled `4x Nexen Winguard 205/55 R16` is classified
- **THEN** the verdict is `reject`
- **AND** the reason identifies the brand rule

#### Scenario: Brand inside the allowlist

- **WHEN** the same specification classifies an offer titled `4x Michelin Alpin 6 205/55 R16`
- **THEN** the brand rule does not reject the offer

#### Scenario: Brand match not demanded

- **WHEN** a specification carries a brand allowlist but does not demand a brand match
- **THEN** the brand rule rejects nothing

#### Scenario: Empty allowlist accepts any brand

- **WHEN** a specification demands a brand match but its allowlist is empty
- **THEN** the brand rule rejects nothing

### Requirement: Condition constraint

The system SHALL reject an offer that is evidently used when the specification requires new items, and evidently new when the specification requires used items.

Because condition is rarely stated explicitly, an offer giving no indication MUST NOT be rejected on condition alone — absence of evidence is not evidence of mismatch. A specification accepting any condition MUST NOT reject on this rule at all.

#### Scenario: Used offer against a new-only specification

- **WHEN** a specification requires new items and an offer title marks it as used
- **THEN** the verdict is `reject`
- **AND** the reason identifies the condition rule

#### Scenario: Condition unstated

- **WHEN** a specification requires new items and an offer title says nothing about condition
- **THEN** the condition rule does not reject the offer

#### Scenario: Any condition accepted

- **WHEN** a specification accepts any condition
- **THEN** the condition rule rejects nothing

### Requirement: Price plausibility

The system SHALL reject an offer whose price is implausibly far from the specification's threshold, using the comparison basis rather than the raw offer price.

The check MUST use the same basis the threshold uses, so a per-item price is never compared against a per-set target. It MUST reject only clear outliers — its purpose is to discard obviously wrong products such as a single valve cap listed under a tyre query, not to enforce the threshold, which is the alerting layer's job.

A specification without a threshold MUST NOT be filtered on price at all.

#### Scenario: Implausibly cheap offer

- **WHEN** a specification targets 480 € for a set of four and an offer's comparison value is 12 €
- **THEN** the verdict is `reject`
- **AND** the reason identifies the price rule

#### Scenario: Above target but plausible

- **WHEN** a specification targets 480 € and an offer's comparison value is 512.40 €
- **THEN** the price rule does not reject the offer — exceeding the target is an alerting decision, not a matching one

#### Scenario: Comparison uses the threshold basis

- **WHEN** a specification targets 480 € total for four items and an offer covers one item at 118 €
- **THEN** the price rule evaluates 472 € rather than 118 €

#### Scenario: Specification without a threshold

- **WHEN** a specification carries no threshold
- **THEN** the price rule rejects nothing

### Requirement: Unresolved price unit forces escalation

The system SHALL classify an offer whose price unit could not be resolved as `uncertain`, regardless of how well its title matches.

Such an offer MUST NOT be accepted, because its price is not comparable and recording it would put an uninterpretable number into the price history. It MUST NOT be rejected on price either, because no price judgement is possible.

Rules that do not depend on price MAY still reject it — an offer that fails the brand rule is wrong regardless of what its price covers.

#### Scenario: Unresolved unit with a matching title

- **WHEN** an offer whose bundle count could not be determined otherwise satisfies every title, brand and condition rule
- **THEN** the verdict is `uncertain`
- **AND** the reason identifies the unresolved price unit

#### Scenario: Unresolved unit and a failed title rule

- **WHEN** an offer with an unresolved unit is missing a required token
- **THEN** the verdict is `reject` — the title rule does not depend on price

#### Scenario: Offer without a price

- **WHEN** an offer carries no price at all
- **THEN** the verdict is `uncertain` rather than `reject`

### Requirement: Bias toward escalation

The system SHALL return `uncertain` rather than `accept` when the specification carries no rule capable of discriminating a matching offer from a non-matching one.

A specification with no required tokens, no required attributes and no brand requirement describes a category too loosely to decide automatically. Accepting everything in that case would fill the price history with unrelated products; escalating asks once and lets the answer sharpen the specification.

Required attributes count as discriminating. A specification that states what the product must be is not loose merely because nobody also wrote a token for it.

#### Scenario: Specification with no discriminating rules

- **WHEN** a specification has no required tokens, no required attributes and does not demand a brand match, and an offer passes every other rule
- **THEN** the verdict is `uncertain` rather than `accept`

#### Scenario: One discriminating rule is enough

- **WHEN** a specification requires at least one token and an offer satisfies it along with every other rule
- **THEN** the verdict is `accept`

#### Scenario: Required attributes discriminate

- **WHEN** a specification carries required attributes but no tokens and no brand requirement, and an offer satisfies every rule
- **THEN** the verdict is `accept` rather than `uncertain`

### Requirement: Every verdict carries its reason

The system SHALL report, alongside each verdict, which rule decided it and the evidence that rule used.

An `accept` MUST record that all rules passed. A `reject` MUST identify the first rule that failed and what it was looking for. An `uncertain` MUST state why no decision was possible, in terms suitable for quoting back to the user in a review question.

#### Scenario: Rejection names its rule

- **WHEN** an offer is rejected for a missing required token
- **THEN** the result identifies the token rule and the token that was missing

#### Scenario: Acceptance records the rules applied

- **WHEN** an offer is accepted
- **THEN** the result records that every applicable rule passed

#### Scenario: Uncertainty is explainable to a user

- **WHEN** an offer is classified as uncertain
- **THEN** the reported reason is a statement a review question can quote without further interpretation

### Requirement: Rule precedence is defined

The system SHALL apply rules in a fixed order and MUST report the first failure rather than an arbitrary one, so that the explanation is stable across runs and versions.

Rules that do not depend on price MUST be evaluated before rules that do, so an offer that is wrong on its face is rejected without reference to a price that may not even be interpretable.

A rule that can reject MUST be evaluated before a rule that can only escalate. An offer contradicting a checkable attribute is wrong whether or not some other attribute is uncheckable, and reporting the uncheckable one would send the user a question about the wrong thing.

#### Scenario: Offer failing two rules

- **WHEN** an offer fails both the token rule and the brand rule
- **THEN** the reported reason is the same on every run

#### Scenario: Wrong product with an unresolved price

- **WHEN** an offer fails the token rule and also has an unresolved price unit
- **THEN** the verdict is `reject`, not `uncertain`

#### Scenario: Contradiction outranks an uncheckable attribute

- **WHEN** an offer contradicts one required attribute and the specification also requires a second attribute that has no matcher
- **THEN** the verdict is `reject` naming the contradicted attribute, not `uncertain`

### Requirement: Required attributes are checked

The system SHALL check every attribute in the specification's required attributes against the offer, and MUST reject an offer that demonstrably contradicts one.

An attribute value MUST NOT be matched as a raw substring of the title. An attribute is a property of the product, and the title expresses it in whatever wording the merchant chose — `season: "winter"` appears as `Winterreifen`, `M+S` or `Alpin`, and `size: "205/55 R16"` appears with or without the space before the rim diameter. Each attribute key therefore has its own matcher, and the matcher decides what counts as a contradiction.

#### Scenario: Season contradicted

- **WHEN** a specification requires the winter season and an offer titled `4x Continental PremiumContact 6 205/55 R16 91V Sommerreifen` is classified
- **THEN** the verdict is `reject`
- **AND** the reason identifies the season attribute

#### Scenario: Season satisfied by a synonym

- **WHEN** a specification requires the winter season and an offer title says `M+S` without the word winter
- **THEN** the attribute rule does not reject the offer

#### Scenario: Size matched despite formatting

- **WHEN** a specification requires size `205/55 R16` and an offer title contains `205/55R16` without a space
- **THEN** the attribute rule does not reject the offer

#### Scenario: Attribute neither confirmed nor contradicted

- **WHEN** a title says nothing either way about a required attribute
- **THEN** the attribute rule does not reject the offer on that attribute alone

#### Scenario: Reason names the attribute

- **WHEN** an offer is rejected on an attribute
- **THEN** the result identifies which attribute failed and what value was required

### Requirement: An attribute with no matcher escalates

The system SHALL classify an offer as `uncertain` when the specification requires an attribute for which no matcher exists, rather than ignoring that attribute.

Silently skipping an unknown constraint is what this change exists to remove: it makes a stored requirement decorative while every surface presents it as active. An unknown attribute is doubt, and doubt is escalated.

#### Scenario: Unknown attribute key

- **WHEN** a specification requires an attribute whose key has no matcher and an offer passes every other rule
- **THEN** the verdict is `uncertain`
- **AND** the reason names the attribute that could not be checked

#### Scenario: Unknown attribute does not mask a rejection

- **WHEN** an offer fails a rule that does not depend on the unknown attribute
- **THEN** the verdict is `reject`, because the offer is wrong regardless of the attribute nobody can check

#### Scenario: Escalation is explainable

- **WHEN** an offer is escalated for an uncheckable attribute
- **THEN** the reported reason is suitable for quoting in a review question without further interpretation
