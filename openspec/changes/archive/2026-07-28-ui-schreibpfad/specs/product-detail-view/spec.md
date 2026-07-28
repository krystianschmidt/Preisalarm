## MODIFIED Requirements

### Requirement: Alert configuration display

The system SHALL show how alerting is configured for the product: the threshold, the basis it applies to, the delivery channel, and whether alerting is enabled.

The threshold amount, the basis it applies to, and whether alerting is enabled MUST be editable. Any control that is present MUST actually take effect — a control that appears editable and silently discards changes is a defect, and so is a value the user can see is wrong but cannot correct.

The delivery channel remains read-only until a second channel exists to choose between.

#### Scenario: Alert configuration shown

- **WHEN** a product with a threshold is opened
- **THEN** the threshold, its basis, and the delivery channel are displayed

#### Scenario: Threshold edited from the detail screen

- **WHEN** the user changes the threshold amount and confirms
- **THEN** the new amount is stored and the screen shows it without a manual reload

#### Scenario: Basis switched from the detail screen

- **WHEN** the user switches the threshold basis between per item and per set
- **THEN** the new basis is stored
- **AND** the displayed price and its unit label reflect the new basis

#### Scenario: Alerting switched off

- **WHEN** the user disables alerting
- **THEN** the product continues to be tracked and the screen shows alerting as inactive

#### Scenario: Invalid input does not reach storage

- **WHEN** the user submits an invalid threshold amount
- **THEN** an error naming the field is shown and the stored configuration is unchanged

## ADDED Requirements

### Requirement: Product actions on the detail screen

The system SHALL offer, on a product's detail screen, the actions that change the product itself: pausing or resuming tracking, and deleting the product.

The available action MUST reflect current state — a paused product offers resuming, an active one offers pausing. Deletion MUST require confirmation and, once complete, MUST navigate away from the detail screen of a product that no longer exists.

#### Scenario: Pause offered for an active product

- **WHEN** an active product's detail screen is open
- **THEN** a pause action is offered and a resume action is not

#### Scenario: Resume offered for a paused product

- **WHEN** a paused product's detail screen is open
- **THEN** a resume action is offered and a pause action is not

#### Scenario: Deletion navigates away

- **WHEN** the user deletes the product from its detail screen and confirms
- **THEN** the product is removed and the user is taken to the product list

#### Scenario: Status change is reflected immediately

- **WHEN** the user pauses the product
- **THEN** the status badge and the paused banner update without a manual reload
