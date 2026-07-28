## ADDED Requirements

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

## MODIFIED Requirements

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
