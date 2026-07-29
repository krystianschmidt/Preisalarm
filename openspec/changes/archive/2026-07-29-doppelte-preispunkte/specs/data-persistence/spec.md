## MODIFIED Requirements

### Requirement: Price history storage

The system SHALL record every accepted offer measurement as a price point, so that a product's price history accumulates over time.

A price point MUST carry the product it belongs to, a timestamp, the merchant, the offer URL, the price, the currency, and the offer title as published. Price points MUST be append-only — a new measurement of the same offer creates a new row rather than overwriting the previous one, because the sequence is the history.

**Append-only describes measurements, not sightings.** One observation of one offer is one row, however many search results it arrived in. A run that writes a row per sighting produces a history whose density reflects the number of search queries rather than the passage of time — and anything reading that history as a sequence of observations, from the chart's "is there enough history" test onward, is then reading a shape the world never had.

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
