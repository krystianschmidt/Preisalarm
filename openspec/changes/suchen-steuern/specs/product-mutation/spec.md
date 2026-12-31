## MODIFIED Requirements

### Requirement: A product can be created

The system SHALL create a tracked product from a validated specification and MUST request a search for it at once.

A new product MUST start active with alerting on. Whether a description finds anything shows only in a search; a day of waiting would mean a day per correction.

#### Scenario: Product created from a specification

- **WHEN** a valid specification is submitted
- **THEN** a product is stored and appears in the product list

#### Scenario: New product is tracked

- **WHEN** a product is created
- **THEN** it is active and its alerting is enabled

#### Scenario: It is searched right away

- **WHEN** a product is created
- **THEN** a search for it is requested, and its page shows that and then the result

#### Scenario: The worker picks it up

- **WHEN** a product is created
- **THEN** the next scheduled run includes it

#### Scenario: Invalid specification creates nothing

- **WHEN** a specification the schema rejects is submitted
- **THEN** no product is created, no search is requested and the offending field is named

## ADDED Requirements

### Requirement: The search interval of a product can be changed

The system SHALL let the user change how often a product is searched. The change touches neither the specification nor any measurement.

#### Scenario: Interval changed

- **WHEN** the user chooses another interval
- **THEN** the next scheduled run follows it, and the price history stays as it is

#### Scenario: Unknown interval

- **WHEN** a value that is no known interval arrives
- **THEN** it is refused and nothing changes
