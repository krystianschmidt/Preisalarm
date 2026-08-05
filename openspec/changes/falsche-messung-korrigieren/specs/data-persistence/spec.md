## MODIFIED Requirements

### Requirement: Price history storage

The system SHALL record every accepted offer measurement as a price point, so that a product's price history accumulates over time.

A price point MUST carry the product it belongs to, a timestamp, the merchant, the offer URL, the price, the currency, and the offer title as published. Price points MUST be append-only — a new measurement of the same offer creates a new row rather than overwriting the previous one, because the sequence is the history.

**Append-only describes measurements, not sightings.** One observation of one offer is one row, however many search results it arrived in. A run that writes a row per sighting produces a history whose density reflects the number of search queries rather than the passage of time — and anything reading that history as a sequence of observations, from the chart's "is there enough history" test onward, is then reading a shape the world never had.

**A measurement the user has withdrawn is marked, never removed, and append-only is not weakened by that.** The mark carries when it was made and a reason from a fixed set; the measurement's own price, timestamp, merchant and published title stay exactly as recorded. Deleting instead would destroy an alert record along with it, because an alert cannot exist without the measurement it announced — and the alert history's premise is that its entries are immutable and never rebuilt.

The absence of a mark MUST mean the measurement counts. Every row recorded before marking existed therefore keeps counting exactly as before, and no backfill is possible or attempted: nothing recorded which past measurements were wrong.

#### Scenario: Repeated measurement appends

- **WHEN** the same offer is measured on two separate runs
- **THEN** two price points exist for that product
- **AND** neither overwrites the other

#### Scenario: One observation is one row

- **WHEN** one run observes the same offer through several of a product's search queries
- **THEN** one price point exists for that observation

#### Scenario: Price point retains the published title

- **WHEN** a price point is recorded
- **THEN** it carries the offer title exactly as the merchant published it

#### Scenario: A withdrawn measurement keeps its record

- **WHEN** a measurement is disregarded
- **THEN** its row remains with its price, timestamp, merchant and published title unchanged

#### Scenario: The mark carries when and why

- **WHEN** a measurement is disregarded
- **THEN** the time of the mark and a reason from the fixed set are stored on it

#### Scenario: An unmarked measurement counts

- **WHEN** a measurement carries no mark
- **THEN** it contributes to every figure derived from history, as before

### Requirement: Alert history storage

The system SHALL record every alert it sends, so that a later run can tell whether a given price point has already been announced and avoid sending it again, and so that what was announced can be reviewed afterwards.

An alert MUST carry the product, the price point that triggered it, a sent-at timestamp, and the channel used.

An alert MUST additionally carry **the values the decision compared**: the threshold amount, the basis both sides shared, the value compared against that threshold, and the desired quantity. Everything else about the alert is immutable — the price point is a measurement, the timestamp is a fact — but all four of these live in the product's specification and can be edited at any time. Without a stored copy, the record can only be explained by reading configuration that may since have changed, which turns a history into a guess.

They are stored as raw values, not as formatted text and not as a delta: the delta is derived from two of them, and a formatted amount cannot be re-rendered on a different basis.

Any of these MAY be absent on records written before they were captured. Absent MUST mean absent: nothing may substitute the product's current specification in their place. A partially present set MUST be treated as absent — a preserved amount labelled from today's quantity is a different claim about money than the one that was made.

**The reference to the price point MUST stay valid for the life of the alert record.** It is why a measurement judged wrong is marked rather than deleted: an alert cannot exist without the measurement it announced, so removing that row would destroy the record that a notification was sent. Marking leaves the reference intact and the recorded comparison untouched.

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

#### Scenario: The referenced measurement outlives its correction

- **WHEN** the measurement an alert references is disregarded
- **THEN** the alert record, its reference and its recorded comparison remain intact
