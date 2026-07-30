## MODIFIED Requirements

### Requirement: Alert history storage

The system SHALL record every alert it sends, so that a later run can tell whether a given price point has already been announced and avoid sending it again, and so that what was announced can be reviewed afterwards.

An alert MUST carry the product, the price point that triggered it, a sent-at timestamp, and the channel used.

An alert MUST additionally carry **the values the decision compared**: the threshold amount, the basis both sides shared, the value compared against that threshold, and the desired quantity. Everything else about the alert is immutable — the price point is a measurement, the timestamp is a fact — but all four of these live in the product's specification and can be edited at any time. Without a stored copy, the record can only be explained by reading configuration that may since have changed, which turns a history into a guess.

They are stored as raw values, not as formatted text and not as a delta: the delta is derived from two of them, and a formatted amount cannot be re-rendered on a different basis.

Any of these MAY be absent on records written before they were captured. Absent MUST mean absent: nothing may substitute the product's current specification in their place. A partially present set MUST be treated as absent — a preserved amount labelled from today's quantity is a different claim about money than the one that was made.

#### Scenario: Sent alert recorded

- **WHEN** an alert is sent for a price point
- **THEN** a record exists linking that product and price point with a timestamp and channel

#### Scenario: Deciding comparison stored with the alert

- **WHEN** an alert is recorded
- **THEN** it carries the threshold amount, the basis, the compared value and the quantity that the decision used

#### Scenario: An older record without a comparison stays readable

- **WHEN** an alert recorded before these values were stored is read
- **THEN** it is returned with no comparison rather than with values taken from the product's current specification

#### Scenario: A partial record is treated as absent

- **WHEN** an alert carries some but not all of the comparison values
- **THEN** it is read as having no comparison rather than being completed from the product

#### Scenario: Prior alert discoverable before sending

- **WHEN** the system checks whether a product has already been alerted for a given price point
- **THEN** the stored alert history answers the question without inspecting any external service
