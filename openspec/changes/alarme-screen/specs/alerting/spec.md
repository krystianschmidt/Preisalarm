## MODIFIED Requirements

### Requirement: Sent alerts are recorded

The system SHALL record every successfully delivered alert with the product, the price point that triggered it, the time, the channel, and **the price threshold it decided against**.

The record MUST be written only after delivery succeeds. It is what the deduplication rule reads, so recording an undelivered alert would silence a product that was never notified.

The threshold is recorded because the record is also the only account of *why* the alert fired, and the threshold it was compared against is editable afterwards. Reading the product's present target to explain a past alert would produce a reason that was never the reason — a falsehood that appears the moment somebody adjusts a target, and appears on the screen whose purpose is traceability.

The threshold is stored as it was applied: the amount and the basis it was compared on. A product without a threshold cannot produce an alert, so this value is present for every alert recorded from now on.

#### Scenario: Successful delivery recorded

- **WHEN** an alert is delivered successfully
- **THEN** a record exists linking the product and the price point, with a timestamp and the channel

#### Scenario: The deciding threshold is recorded

- **WHEN** an alert is delivered successfully
- **THEN** the record carries the threshold amount and basis the decision used

#### Scenario: A later edit does not change the record

- **WHEN** the product's threshold is changed after an alert was recorded
- **THEN** the stored alert still carries the threshold that was in force when it fired

#### Scenario: Record precedes the next decision

- **WHEN** an alert has been recorded and the decision runs again for the same price point
- **THEN** the recorded alert is what makes the second decision decline
