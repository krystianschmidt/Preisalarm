## ADDED Requirements

### Requirement: Matching rules are amended, never reconstructed

The system SHALL amend a product's matching rules on an existing specification, preserving every field the amendment does not concern.

This is the rule that already governs threshold edits, extended to the one other place a specification is written from a partial view of it. A review answer knows about a token in a title; it knows nothing about the product's search queries, attribute maps, brand allowlist or threshold. Building a specification from what the answer knows would drop all of them — and the result would still validate, because they all have defaults, so the product would keep running while matching different things and nothing would report an error.

An amendment MUST be validated before it is stored, and an amendment producing an invalid specification MUST leave the stored one untouched.

#### Scenario: Rule added to an existing specification

- **WHEN** a matching rule is added by a review answer
- **THEN** the stored specification contains the new rule

#### Scenario: Unrelated fields preserved

- **WHEN** a matching rule is added to a specification carrying search queries, attribute maps, a brand allowlist and a threshold
- **THEN** all of them are unchanged afterwards

#### Scenario: Duplicate rule does not accumulate

- **WHEN** a rule that the specification already contains is added again
- **THEN** the specification is not left holding the same rule twice

#### Scenario: Rule removed on reversal

- **WHEN** a rule added by an answer is withdrawn
- **THEN** it is removed from the stored specification and the remaining rules are unchanged

#### Scenario: Invalid amendment rejected

- **WHEN** an amendment would produce a specification the schema rejects
- **THEN** nothing is written and the reported error identifies the offending field
