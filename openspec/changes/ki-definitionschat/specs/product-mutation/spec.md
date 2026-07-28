## ADDED Requirements

### Requirement: A product can be created

The system SHALL create a tracked product from a validated specification.

Until now this capability covered changing and deleting a product only, because nothing outside the development seed could make one. That left the tool unusable by its own user: every screen read products, and the only way to add one was to edit source and wipe the database.

A new product MUST start active with alerting on. Creating something that is immediately dormant would make the first run look broken; both are reversible with one click on the detail screen.

#### Scenario: Product created from a specification

- **WHEN** a valid specification is submitted
- **THEN** a product is stored and appears in the product list

#### Scenario: New product is tracked

- **WHEN** a product is created
- **THEN** it is active and its alerting is enabled

#### Scenario: Invalid specification creates nothing

- **WHEN** a specification the schema rejects is submitted
- **THEN** no product is created and the offending field is named

### Requirement: The threshold is lifted on creation, not only on edit

The system SHALL write the price threshold into the lifted `threshold_amount` and `threshold_scope` columns when a product is created, in the same transaction as the specification itself.

The threshold lives twice — inside `spec_json` and in the lifted columns the worker and the list read. Threshold *edits* already handle this in one transaction. Creation writing only the specification would produce a product whose target the interface shows and the worker cannot see, which is worse than an edit going wrong: it would never have worked, so there is no "it used to be fine" to notice.

A product created without a threshold is allowed — it is tracked and never alerts — but the two representations MUST agree about that too.

#### Scenario: Threshold readable from the lifted columns

- **WHEN** a product is created with a price threshold
- **THEN** the lifted columns carry the same amount and scope as the stored specification

#### Scenario: Product without a threshold

- **WHEN** a product is created with no price threshold
- **THEN** the lifted columns are empty and the product is tracked without alerting on a target

#### Scenario: Creation is atomic

- **WHEN** any part of creating a product fails
- **THEN** nothing is written
