## ADDED Requirements

### Requirement: A stored required attribute is never inert

The system SHALL ensure that every attribute a user states as required has an effect: it is either checked during matching, or the offer is escalated because it cannot be checked.

A required attribute MUST NOT be silently ignored. The field is offered in the interface, stored, and displayed back under the product's specification — a user reading those surfaces is entitled to conclude the constraint is active. A constraint that is displayed as active and enforced nowhere is a defect regardless of how the matching otherwise behaves.

Optional attributes carry no such obligation. They exist to influence ranking, and until ranking exists they are explicitly descriptive.

#### Scenario: Required attribute affects the outcome

- **WHEN** a specification states a required attribute and an offer contradicts it
- **THEN** the offer does not silently pass

#### Scenario: Uncheckable required attribute is surfaced

- **WHEN** a specification states a required attribute the system cannot check
- **THEN** offers are escalated rather than accepted, so the gap is visible to the user

#### Scenario: Optional attribute carries no guarantee

- **WHEN** a specification states an optional attribute
- **THEN** matching is not obliged to check it, and no escalation follows from it

#### Scenario: Displayed specification matches enforced specification

- **WHEN** a product's specification is displayed
- **THEN** every required attribute shown is one that matching either enforces or escalates on
