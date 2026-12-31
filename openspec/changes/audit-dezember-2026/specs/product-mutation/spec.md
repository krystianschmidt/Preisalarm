## MODIFIED Requirements

### Requirement: Editing the price threshold

The system SHALL let the user change a product's price threshold: its amount, its scope, or both. The user MUST also be able to remove the threshold entirely, leaving the product tracked without alerting.

An amount MUST be read as it was typed, with a comma or a point as the decimal sign. A point groups thousands only where three digits follow it. What cannot be read as one amount MUST be refused, not reduced to the part that looks like a number: `480.50` stored as 48050 is a target every offer meets.

A threshold submitted without a currency is meant in the one the product is tracked in, and MUST NOT change it.

Changing the scope MUST NOT silently reinterpret the amount: switching from per-item to total changes what the number means, and the user must be shown the effect before it is stored.

The threshold edit MUST use the same write path as every other specification change, so that the stored specification and the lifted columns have one place where they are kept in step rather than two. It MUST NOT discard the product's recorded match decisions: a changed price target says nothing about whether an offer is the product.

#### Scenario: Threshold amount changed

- **WHEN** the user changes a product's target from 480 € to 450 €
- **THEN** the stored threshold amount is 450 €
- **AND** the displayed delta is recomputed against the new target

#### Scenario: Amount typed with a point

- **WHEN** the user submits `480.50`
- **THEN** the stored threshold amount is 480,50 €

#### Scenario: Amount with grouped thousands

- **WHEN** the user submits `1.299,00`
- **THEN** the stored threshold amount is 1299,00 €

#### Scenario: Currency is kept

- **WHEN** the target of a product tracked in CHF is changed
- **THEN** the stored target is in CHF

#### Scenario: Threshold scope changed

- **WHEN** the user switches a threshold from total to per-item
- **THEN** the stored scope is per-item
- **AND** every surface showing that product's price updates its unit label accordingly

#### Scenario: Threshold removed

- **WHEN** the user removes a product's threshold
- **THEN** the product remains tracked
- **AND** no delta or target-reached state is shown for it

#### Scenario: Invalid threshold rejected

- **WHEN** the user submits a threshold amount that is zero, negative, or not a number
- **THEN** the change is rejected with a message naming the field
- **AND** the stored threshold is unchanged

#### Scenario: Threshold edit keeps recorded decisions

- **WHEN** only the price threshold is changed
- **THEN** the product's recorded match decisions are unchanged

### Requirement: Mutations execute on the server

The system SHALL perform every mutation in server-side code. Client components MUST NOT hold a database connection or construct database statements.

A control that triggers a mutation MUST pass only the identifiers and values needed, never a database handle or a query. Every identifier MUST be checked where it arrives and refused unless it is a whole positive number: the leading digits of `7abc` name a different product, and the mutation may be its deletion.

A completed mutation MUST refresh every screen. A price target appears on five of them and an answered question on four, and a list of the affected ones is out of date with the next screen that shows either.

A mutation whose answer never arrives MUST surface as an error at the control that triggered it, not as a control that did nothing.

#### Scenario: Mutation triggered from an interactive control

- **WHEN** the user activates a control that changes a product
- **THEN** the change is executed on the server
- **AND** the client component passes only the product identifier and the new values

#### Scenario: Unreadable identifier

- **WHEN** a mutation is called with the identifier `7abc`
- **THEN** it is refused and nothing is written

#### Scenario: Screens reflect the change without a manual reload

- **WHEN** a mutation completes
- **THEN** the affected screens show the new state without the user reloading the page

#### Scenario: Server not reachable

- **WHEN** a control triggers a mutation while the server is not running
- **THEN** the user sees an error message and the page stays usable
