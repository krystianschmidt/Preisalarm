## MODIFIED Requirements

### Requirement: Watchlist table

The system SHALL present all tracked products in a table showing, per product: title, type, status, current price, target, delta, a price-history sparkline, and when it was last checked.

A product with no recorded price MUST show that its price is not yet known rather than showing a zero or an empty cell.

**A product that has been searched and matched nothing MUST be distinguishable in the list from one that has not been searched yet.** The list is where products are compared, so it is the surface where "this one has produced nothing across six runs while the others produce prices" can be noticed without already suspecting it. On the detail screen the distinction is only reachable by someone who went looking.

The list states *that* it happened, not why. The rules that rejected the offers belong on the detail screen; here the two states must simply not read alike.

Where such a state is shown, it MUST carry the number of recorded runs it was drawn from, because the records begin at an arbitrary date and say nothing about the runs before it.

#### Scenario: Product row shows its figures

- **WHEN** a tracked product with price history is listed
- **THEN** its row shows the current price, the target, the delta, and a sparkline of its history

#### Scenario: Product without price history

- **WHEN** a product has no recorded price points
- **THEN** its row states that no price is known yet and shows no sparkline

#### Scenario: Row states are visually distinct

- **WHEN** the table contains a product that reached its target and a paused product
- **THEN** each is visually distinguishable from an ordinary active row

#### Scenario: Searched-and-empty is distinguishable from not-yet-searched

- **WHEN** the list contains a newly created product and one that has matched nothing across several runs
- **THEN** the two rows do not read the same

#### Scenario: The count of runs is stated

- **WHEN** a row states that a product has produced nothing
- **THEN** how many recorded runs that covers is stated with it

#### Scenario: The list diagnoses nothing

- **WHEN** a product has matched nothing
- **THEN** the row says so without naming a cause or a remedy

#### Scenario: The row agrees with the detail screen

- **WHEN** a product has an unanswered question but no run record
- **THEN** its row reports it as awaiting an answer, matching what opening it would say
