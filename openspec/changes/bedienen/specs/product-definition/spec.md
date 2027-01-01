## ADDED Requirements

### Requirement: A product can be created from another one

The system SHALL offer to start a new product from the details of an existing one, in the form in which products are created, with nothing stored before it is sent.

It serves a second size or quantity, and it is the only way from one model to a kind of product, because the type is fixed once a product exists. The title MUST differ from the original's, so that the two can be told apart in the list. Neither history nor answers are taken over: they belong to the other question.

#### Scenario: Copy opened

- **WHEN** the user copies a product
- **THEN** the form for a new product is open with its details, and the title says that it is a copy

#### Scenario: Copy abandoned

- **WHEN** the user leaves the form
- **THEN** there is no new product

#### Scenario: Original does not exist

- **WHEN** the address names a product that does not exist
- **THEN** the form is empty and works
