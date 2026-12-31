## ADDED Requirements

### Requirement: A recorded measurement can be corrected

The system SHALL provide a mutation that marks one price point as disregarded, and one that reverses it, both following the same rules as every other mutation here.

The mutation MUST return a result rather than throwing — a server action that throws surfaces as a silent no-op, which is worse here than elsewhere: the user's whole reason for acting is that the number on screen is wrong, and a failure that leaves it unchanged is indistinguishable from a failure to notice.

It MUST identify the measurement by its own identifier and the product it belongs to, so that a stale screen cannot mark a measurement that has since moved. A request naming a measurement that does not belong to that product MUST be refused rather than applied.

It MUST be transactional. The mark and its reason are a single fact, and a mark stored without its reason would be a correction nobody can later account for.

Marking a measurement MUST NOT touch the product's specification, its match decisions, its review items, or any alert record. This is a correction of one recorded observation and nothing else — and each of those has its own mutation with its own consequences.

#### Scenario: Marking returns a result

- **WHEN** marking a measurement fails
- **THEN** the caller receives an error result rather than an exception

#### Scenario: Mismatched product is refused

- **WHEN** a request names a measurement that belongs to a different product
- **THEN** it is refused and nothing is written

#### Scenario: Mark and reason are one write

- **WHEN** a measurement is marked
- **THEN** the mark and its reason are stored together or not at all

#### Scenario: Reversal restores the previous state

- **WHEN** a mark is reversed
- **THEN** the measurement carries no mark and no reason

#### Scenario: Nothing else changes

- **WHEN** a measurement is marked or its mark reversed
- **THEN** the product's specification, matches, review items and alert records are untouched

### Requirement: An offer can be excluded and let in again

The system SHALL provide a mutation that excludes the offer behind one price point, and one that lifts the exclusion, both following the same rules as every other mutation here.

The offer MUST be identified by one of its measurements and the product it belongs to. The decision about the offer and the marks on its measurements MUST be stored together or not at all: a decision alone would leave the figures resting on an offer nobody measures any more.

A quantity the user once gave for the offer MUST survive both. It answered a different question.

#### Scenario: Decision and marks are one write

- **WHEN** an offer is excluded
- **THEN** the decision and the marks on its measurements are stored together or not at all

#### Scenario: Mismatched product is refused

- **WHEN** a request names a measurement that belongs to a different product
- **THEN** it is refused and nothing is written

#### Scenario: Another product with the same offer

- **WHEN** two products have measured the same offer and it is excluded from one
- **THEN** the other keeps its measurements and goes on measuring it

#### Scenario: The quantity survives

- **WHEN** an offer the user once confirmed as a set of two is excluded and let in again
- **THEN** its price is still read as that of two

#### Scenario: An exclusion is no reason

- **WHEN** a request to withdraw a single measurement gives the exclusion as its reason
- **THEN** it is refused, because it would mark the reading and leave the offer to be measured again

### Requirement: A correction is reversible and therefore not confirmed

The system SHALL offer the correction without a confirmation dialog, and MUST offer its reversal afterwards.

Confirmation matches consequence: deletion is irreversible and is confirmed, pausing is reversible and gets an undo instead. Adding a dialog to a reversible action trains people to dismiss dialogs, which is paid for at the one that matters.

The reversal MUST also be reachable from the disregarded measurement itself, not only from a transient notice. The consequence of this action appears away from the click — a rescaled chart, a moved extreme — and whoever notices it is no longer looking at a toast.

#### Scenario: No dialog

- **WHEN** the user disregards a measurement
- **THEN** it is applied without a confirmation dialog

#### Scenario: Immediate undo offered

- **WHEN** a measurement has just been disregarded
- **THEN** an undo is offered

#### Scenario: Undo still available later

- **WHEN** a disregarded measurement is displayed at any later time
- **THEN** the action to reinstate it is available there
