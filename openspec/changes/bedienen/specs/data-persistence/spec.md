## MODIFIED Requirements

### Requirement: Product storage

The system SHALL persist each tracked product with its full specification, so that the specification remains the single source of truth for search, matching, alerting and display.

A product record MUST carry the serialized specification, a title, a type, an alert threshold amount and scope, a currency, a status, what it reports, and a creation timestamp. The status is active, paused or done, and MUST default to active. Done means bought: the record then carries the day, and what was paid and where if the user said so. None of the three MUST be set on any other product.

#### Scenario: Product persisted with its specification

- **WHEN** a validated specification is stored as a product
- **THEN** the record carries the serialized specification and is readable back as an equal specification

#### Scenario: Paused product excluded from active selection

- **WHEN** products are selected for a scheduled run and one product's status is paused
- **THEN** that product is not returned

#### Scenario: Bought product excluded from active selection

- **WHEN** products are selected for a scheduled run and one product was bought
- **THEN** that product is not returned

#### Scenario: Products from before

- **WHEN** a database from before is updated
- **THEN** every product keeps its status, and reports a reached target once and nothing else

### Requirement: Alert history storage

The system SHALL record every alert it sends, so that a later run can tell whether a given price point has already been announced and avoid sending it again, and so that what was announced can be reviewed afterwards.

An alert MUST carry the product, its reason, a sent-at timestamp, the channel used and the text as it was sent. It MUST carry the price point it was about, unless it was about none: a message that names nothing but classified ads is about no price. Where it was held back, it MUST carry the moment it was to arrive.

An alert about a reached target MUST additionally carry **the values the decision compared**: the threshold amount, the basis both sides shared, the value compared against that threshold, and the desired quantity. Any other carries those of them it had. Everything else about the alert is immutable — the price point is a measurement, the timestamp is a fact — but all four of these live in the product's specification and can be edited at any time. Without a stored copy, the record can only be explained by reading configuration that may since have changed, which turns a history into a guess.

They are stored as raw values, not as formatted text and not as a delta: the delta is derived from two of them, and a formatted amount cannot be re-rendered on a different basis.

Any of these MAY be absent on records written before they were captured. Absent MUST mean absent: nothing may substitute the product's current specification in their place. A partially present set on an alert about a target MUST be treated as absent — a preserved amount labelled from today's quantity is a different claim about money than the one that was made.

**The reference to the price point MUST stay valid for the life of the alert record.** It is why a measurement judged wrong is marked rather than deleted: an alert about a price cannot exist without the measurement it announced, so removing that row would destroy the record that a notification was sent. Marking leaves the reference intact and the recorded comparison untouched.

#### Scenario: Sent alert recorded

- **WHEN** an alert is sent for a price point
- **THEN** a record exists linking that product and price point with a timestamp and channel

#### Scenario: Deciding comparison stored with the alert

- **WHEN** an alert about a reached target is recorded
- **THEN** it carries the threshold amount, the basis, the compared value and the quantity that the decision used

#### Scenario: An older record without a comparison stays readable

- **WHEN** an alert recorded before these values were stored is read
- **THEN** it is returned with no comparison rather than with values taken from the product's current specification

#### Scenario: A partial record is treated as absent

- **WHEN** an alert about a target carries some but not all of the comparison values
- **THEN** it is read as having no comparison rather than being completed from the product

#### Scenario: Prior alert discoverable before sending

- **WHEN** the system checks whether a product has already been alerted for a given price point
- **THEN** the stored alert history answers the question without inspecting any external service

#### Scenario: The referenced measurement outlives its correction

- **WHEN** the measurement an alert references is disregarded
- **THEN** the alert record, its reference and its recorded comparison remain intact

#### Scenario: Alert about ads only

- **WHEN** an alert that names only classified ads is recorded
- **THEN** the record holds its text, and neither a price point nor a compared value

#### Scenario: Alerts from before

- **WHEN** a database from before is updated
- **THEN** every recorded alert is still there, as one about a reached target and without a text
