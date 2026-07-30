## MODIFIED Requirements

### Requirement: Specification display

The system SHALL show the product's stored specification in readable form: its attributes, allowed brands, desired quantity, condition, target and the basis that target uses, **its search queries and its match rules**.

The displayed specification MUST come from the stored specification, so what the user sees is what matching actually uses.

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

#### Scenario: Search queries visible

- **WHEN** a product is opened
- **THEN** the queries its runs search for are shown

#### Scenario: Learned match rules visible

- **WHEN** a review answer has added a match rule to the specification
- **THEN** that rule appears in the displayed specification

## ADDED Requirements

### Requirement: The specification is edited where it is displayed

The system SHALL offer editing of the specification on the product detail screen, on the same surface that displays it.

This is where the review queue's specification question sends the user, and it is the only screen that already shows what a specification contains. A separate editing route would put the current values and the fields that change them on different screens, so the user would be editing from memory.

A control is either absent or it works: fields the system cannot honour — the product's type — MUST be shown as fixed rather than rendered editable and refused on save.

#### Scenario: Editing reachable from the specification

- **WHEN** a product is opened
- **THEN** its specification can be edited from that screen

#### Scenario: Current values are the starting point

- **WHEN** the editing surface is opened
- **THEN** it is populated from the stored specification

#### Scenario: Fixed fields are not offered as editable

- **WHEN** the editing surface is shown
- **THEN** the product's type is presented as fixed rather than as an editable field that would be refused

#### Scenario: A rejected edit says which field

- **WHEN** an edit is refused
- **THEN** the message names the field and the previous values remain on screen
