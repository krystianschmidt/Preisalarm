# product-spec

## Purpose

The tracked-product specification — its field set, validation rules, defaults, and the guarantee that an invalid spec never reaches storage or the matching pipeline. Also covers serialization to and from the stored representation, and derivation of the LLM tool schema from the same definition.

This is the object the whole product revolves around. Search queries, matching, alerting and every UI surface derive from it, which is why it is defined exactly once and validated at every boundary it crosses.

## Requirements

### Requirement: Product specification schema

The system SHALL define the tracked-product specification as a single validated schema covering both concrete products (a fixed model) and fuzzy categories (attributes plus a brand allowlist).

The schema MUST carry: a discriminator distinguishing concrete from category, a human-readable title, a category name, required and optional attributes as string key-value maps, a brand allowlist, a desired quantity, a condition, an optional price threshold, at least one search query, and match rules.

A specification MUST be rejected when it declares no search query, because a specification that cannot be searched for is inert and would consume a scheduling slot forever without producing a single offer.

#### Scenario: Valid category specification accepted

- **WHEN** a specification for winter tyres is validated, carrying size and season attributes, a three-brand allowlist, quantity 4, condition new, a total-scope threshold, and three search queries
- **THEN** validation succeeds and yields a typed specification

#### Scenario: Valid concrete specification accepted

- **WHEN** a specification of type concrete is validated, carrying a title, a category, quantity 1, and one search query
- **THEN** validation succeeds

#### Scenario: Specification without search queries rejected

- **WHEN** a specification is validated whose search query list is empty
- **THEN** validation fails and the reported error identifies the search query field

#### Scenario: Specification with an unknown type rejected

- **WHEN** a specification declares a type that is neither concrete nor category
- **THEN** validation fails

### Requirement: Defaults applied on validation

The system SHALL apply documented defaults during validation so that an incomplete but otherwise valid specification becomes fully determined, rather than leaving consumers to invent fallbacks independently.

Quantity MUST default to 1, condition MUST default to new, currency MUST default to EUR, and the attribute maps, brand allowlist and match rules MUST default to empty rather than being absent.

#### Scenario: Omitted optional fields receive defaults

- **WHEN** a specification is validated that omits quantity, condition, attribute maps, brand allowlist and match rules
- **THEN** the validated result carries quantity 1, condition new, empty attribute maps, an empty brand allowlist, and empty match rules
- **AND** no field of the validated result is undefined

### Requirement: Price threshold consistency

The system SHALL validate the price threshold as a unit, because its parts are only meaningful together.

When a threshold is present it MUST carry a scope of either per-unit or total, a positive amount, and a currency. A threshold amount that is zero or negative MUST be rejected. A specification without a threshold MUST remain valid — it is tracked for price history without alerting.

#### Scenario: Threshold without a scope rejected

- **WHEN** a specification carries a threshold amount but no scope
- **THEN** validation fails and the reported error identifies the scope field

#### Scenario: Non-positive threshold amount rejected

- **WHEN** a specification carries a threshold whose amount is zero or negative
- **THEN** validation fails

#### Scenario: Specification without a threshold is valid

- **WHEN** a specification carries no threshold at all
- **THEN** validation succeeds and the specification is eligible for tracking without alerting

### Requirement: Validation at every storage boundary

The system SHALL validate a specification when it is read from storage, not only when it is written, because stored data predates the current schema and may have been written by an earlier version or edited by hand.

Reading a specification that fails validation MUST raise an error identifying the offending field. It MUST NOT yield a partially populated specification.

#### Scenario: Stored specification validated on read

- **WHEN** a stored specification is read and it satisfies the schema
- **THEN** a typed specification is returned

#### Scenario: Corrupt stored specification rejected on read

- **WHEN** a stored specification is read that is missing a required field or holds a value of the wrong type
- **THEN** an error is raised identifying the field
- **AND** no partially populated specification is returned

#### Scenario: Round trip preserves the specification

- **WHEN** a valid specification is serialized and then read back
- **THEN** the result equals the validated original, including applied defaults

### Requirement: Single definition drives the LLM tool schema

The system SHALL derive the JSON Schema used by the definition chat's tool from the same schema definition used for validation, rather than maintaining a hand-written copy.

The derived schema MUST accept exactly what validation accepts. A field added to the specification MUST appear in the derived tool schema without a separate edit.

#### Scenario: Derived schema covers every specification field

- **WHEN** the tool schema is derived
- **THEN** it declares every field of the specification schema, and its required fields match those the validator demands

#### Scenario: Model output accepted by the tool schema also passes validation

- **WHEN** a specification object that conforms to the derived tool schema is validated
- **THEN** validation succeeds

### Requirement: A stored required attribute is never inert

The system SHALL ensure that every attribute a user states as required has an effect: it is either checked during matching, or the offer is escalated because it cannot be checked.

A required attribute MUST NOT be silently ignored. The field is offered in the interface, stored, and displayed back under the product's specification — a user reading those surfaces is entitled to conclude the constraint is active. A constraint that is displayed as active and enforced nowhere is a defect regardless of how the matching otherwise behaves.

Escalation is the safe behaviour, not an acceptable resting place. An uncheckable required attribute escalates **every** offer for that product for as long as it is stored, and no answer in the review queue can clear it — the product produces nothing but unanswerable questions. A specification carrying such a key MUST therefore be refused at every boundary that writes one, whether the key was generated by the definition chat or typed by a person, and the refusal MUST name the key. One implementation of that check serves both paths; two copies drift the moment a matcher is added, and the stale copy's failure is a product that can never be reviewed.

Optional attributes carry no such obligation. They exist to influence ranking, and until ranking exists they are explicitly descriptive. When optional attributes are displayed, the system MUST distinguish them from required constraints and state that they are not checked.

#### Scenario: Required attribute affects the outcome

- **WHEN** a specification states a required attribute and an offer contradicts it
- **THEN** the offer does not silently pass

#### Scenario: Uncheckable required attribute is surfaced

- **WHEN** a specification states a required attribute the system cannot check
- **THEN** offers are escalated rather than accepted, so the gap is visible to the user

#### Scenario: Uncheckable required attribute cannot be stored

- **WHEN** a specification carrying a required attribute no matcher can check is submitted, from any source
- **THEN** it is refused and the message names the key

#### Scenario: Optional attribute carries no guarantee

- **WHEN** a specification states an optional attribute
- **THEN** matching is not obliged to check it, and no escalation follows from it

#### Scenario: Displayed optional attribute names its status

- **WHEN** an optional attribute is shown in a product's specification
- **THEN** it is identified as descriptive and not checked rather than presented as an enforced constraint

#### Scenario: Displayed specification matches enforced specification

- **WHEN** a product's specification is displayed
- **THEN** every required attribute shown is one that matching either enforces or escalates on
