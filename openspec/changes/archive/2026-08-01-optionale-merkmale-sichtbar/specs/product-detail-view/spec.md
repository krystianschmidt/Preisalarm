## MODIFIED Requirements

### Requirement: Specification display

The system SHALL show the product's stored specification in readable form: its required and optional attributes, allowed brands, desired quantity, condition, target and the basis that target uses, **its search queries and its match rules**.

The displayed specification MUST come from the stored specification, so what the user sees is what matching actually uses. Optional attributes MUST be visually distinguished from enforced constraints and MUST state that they are descriptive and currently not checked.

Search queries and match rules were previously omitted. That was defensible while nothing could be edited — they are internal detail — and is not once the screen becomes the place a specification is corrected: the queries decide what is searched for at all, and the match rules are where a review answer's learning is deposited. A user asked to sharpen a product cannot do it against a display that hides two of the fields doing the work, and a learned rule that appears nowhere is a constraint the user has no way to notice, review, or withdraw.

#### Scenario: Category specification displayed

- **WHEN** a category product is opened
- **THEN** its attributes, brand allowlist, quantity, condition and target basis are shown

#### Scenario: Concrete specification displayed

- **WHEN** a concrete product is opened
- **THEN** its type, condition and target are shown without empty category-only fields

#### Scenario: Specification reflects storage

- **WHEN** the stored specification contains a required attribute
- **THEN** that attribute appears in the displayed specification

#### Scenario: Optional attributes remain visible and honest

- **WHEN** the stored specification contains one or more optional attributes
- **THEN** every optional key and value appears in the ordinary read view as descriptive and not checked

#### Scenario: No empty optional group

- **WHEN** the stored specification contains no optional attribute
- **THEN** the read view does not render an empty descriptive-attributes group

#### Scenario: Search queries visible

- **WHEN** a product is opened
- **THEN** the queries its runs search for are shown

#### Scenario: Learned match rules visible

- **WHEN** a review answer has added a match rule to the specification
- **THEN** that rule appears in the displayed specification
