## MODIFIED Requirements

### Requirement: Alert history storage

The system SHALL record every alert it sends, so that a later run can tell whether a given price point has already been announced and avoid sending it again, and so that what was announced can be reviewed afterwards.

An alert MUST carry the product, the price point that triggered it, a sent-at timestamp, and the channel used.

An alert MUST additionally carry **the threshold amount and basis the decision compared against**. Everything else about the alert is immutable — the price point is a measurement, the timestamp is a fact — but the threshold lives in the product's specification and can be edited at any time. Without a stored copy, the record can only be explained by reading configuration that may since have changed, which turns a history into a guess.

The stored threshold MAY be absent on records written before it was captured. Absent MUST mean absent: nothing may substitute the product's current target in its place.

#### Scenario: Sent alert recorded

- **WHEN** an alert is sent for a price point
- **THEN** a record exists linking that product and price point with a timestamp and channel

#### Scenario: Deciding threshold stored with the alert

- **WHEN** an alert is recorded
- **THEN** it carries the threshold amount and basis that the decision used

#### Scenario: An older record without a threshold stays readable

- **WHEN** an alert recorded before thresholds were stored is read
- **THEN** it is returned with no threshold rather than with the product's current one

#### Scenario: Prior alert discoverable before sending

- **WHEN** the system checks whether a product has already been alerted for a given price point
- **THEN** the stored alert history answers the question without inspecting any external service
