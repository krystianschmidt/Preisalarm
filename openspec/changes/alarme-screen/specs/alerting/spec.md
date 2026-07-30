## MODIFIED Requirements

### Requirement: Sent alerts are recorded

The system SHALL record every successfully delivered alert with the product, the price point that triggered it, the time, the channel, and **the comparison it decided on**.

The record MUST be written only after delivery succeeds. It is what the deduplication rule reads, so recording an undelivered alert would silence a product that was never notified.

The comparison is recorded because the record is also the only account of *why* the alert fired, and every input to that comparison lives in the product's specification, which is editable afterwards. Reading the present specification to explain a past alert would produce a reason that was never the reason — a falsehood that appears the moment somebody adjusts a target, and appears on the screen whose purpose is traceability.

The comparison is stored as it was applied, as the raw values the decision read: the threshold amount, the basis both sides were compared on, the value that was compared against it, and the quantity that basis refers to. The compared value is not recoverable afterwards — deriving it from the price point needs the offer's bundle count *and* the desired quantity — and the quantity is what decides whether an amount means "per item" or "for the whole set". A product without a threshold cannot produce an alert, so all of these are present for every alert recorded from now on.

#### Scenario: Successful delivery recorded

- **WHEN** an alert is delivered successfully
- **THEN** a record exists linking the product and the price point, with a timestamp and the channel

#### Scenario: The deciding comparison is recorded

- **WHEN** an alert is delivered successfully
- **THEN** the record carries the threshold amount, the basis, the compared value and the quantity the decision used

#### Scenario: A later edit does not change the record

- **WHEN** the product's threshold is changed after an alert was recorded
- **THEN** the stored alert still carries the threshold that was in force when it fired

#### Scenario: A later change of set size does not change the record

- **WHEN** the product's quantity is changed after an alert was recorded
- **THEN** the stored alert still carries the quantity that was in force when it fired

#### Scenario: Record precedes the next decision

- **WHEN** an alert has been recorded and the decision runs again for the same price point
- **THEN** the recorded alert is what makes the second decision decline
