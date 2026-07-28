## RENAMED Requirements

- FROM: `### Requirement: The same open question is not asked twice`
- TO: `### Requirement: The same question is not asked twice`

## MODIFIED Requirements

### Requirement: The same question is not asked twice

The system SHALL NOT create a review item for an offer whose uncertainty the user has already been asked about or has already answered, for the same reason.

A run repeated daily would otherwise create a new question for the same ambiguous offer every day, and the review queue becomes something the user abandons — the same failure alert deduplication exists to prevent, in a different table.

Restricting this to *open* items was sufficient only while nothing could be answered. Once answers exist, an answered item leaves no open item behind, so the next run finds nothing to suppress it and asks again — and the more diligently the user works through the queue, the faster it refills. An answered decision MUST therefore suppress its own repetition as effectively as an open one does.

#### Scenario: Repeated uncertain offer

- **WHEN** an offer that already has an open review item is classified as uncertain again
- **THEN** no second review item is created

#### Scenario: Answered question is not asked again

- **WHEN** an offer the user has already answered is classified as uncertain again for the same reason
- **THEN** no new review item is created

#### Scenario: Resolved question does not block a different one

- **WHEN** an offer's earlier review item was answered and the offer is uncertain again for a different reason
- **THEN** a new review item may be created

#### Scenario: Different offers ask separately

- **WHEN** two different offers of the same product are uncertain
- **THEN** each gets its own review item

## ADDED Requirements

### Requirement: A confirmed offer is treated as accepted on later runs

The system SHALL classify an offer the user has confirmed as accepted on subsequent runs, without asking again.

An offer confirmed once is a decision about that offer, and the price history of a product is only continuous if the offer keeps producing price points. Suppressing the question but also dropping the offer would answer the queue's problem by creating a gap in the data — the confirmation would silence the system rather than teach it.

#### Scenario: Confirmed offer keeps producing price points

- **WHEN** an offer the user confirmed is seen again in a later run
- **THEN** a price point is recorded for it

#### Scenario: Rejected offer produces nothing

- **WHEN** an offer the user rejected is seen again in a later run
- **THEN** no price point, match or review item is created for it
