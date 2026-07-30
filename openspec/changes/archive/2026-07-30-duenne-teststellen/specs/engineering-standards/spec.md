## MODIFIED Requirements

### Requirement: Test coverage is measured, not assumed

The system SHALL measure test coverage and make the result visible, so that a large number of passing tests is not mistaken for a well-covered surface.

Coverage MUST be reported per module. Modules whose coverage is materially below the rest MUST be identified explicitly rather than averaged away in a single figure.

The measurement MUST cover what tests are responsible for. A module MAY be excluded only where something else establishes that it works, and that something else MUST be named where the exclusion is declared. Excluding a module because its figure is inconvenient is forbidden: a total dragged down by code nobody intends to unit-test cannot distinguish a gap from a decision, so the reader learns nothing from it moving.

A module MUST NOT be tested for the purpose of raising the figure. That is the behaviour a coverage target produces, and the absence of a target is deliberate.

#### Scenario: Coverage reported

- **WHEN** the coverage command runs
- **THEN** per-module coverage is reported

#### Scenario: Thin coverage identified

- **WHEN** a module's coverage is materially below the others
- **THEN** it is named, so the gap is a known fact rather than an accident

#### Scenario: An exclusion carries its justification

- **WHEN** a module is excluded from the measurement
- **THEN** what establishes its correctness instead is recorded alongside the exclusion

#### Scenario: A deliberate exclusion is not counted as a gap

- **WHEN** a module is verified by other means and excluded
- **THEN** it does not appear among the thin spots, because it is not one

### Requirement: Documented claims are marked verified or assumed

The system SHALL distinguish, in its documentation, statements checked against reality from statements that are still assumptions.

This project already carries assumptions that look like facts — an unverified provider field mapping and price-plausibility constants with no data behind them. Any documentation claim about external behaviour MUST carry that distinction, so a reader can tell what is known from what is merely written down.

A verified claim about a **measured value** MUST carry the date it was measured and the command that produced it. Such a claim is true on the day it is written and decays without anything failing: the code moves, nothing re-measures, and a bare number gives a reader no way to suspect it. The date is what makes staleness visible rather than silent.

A measured value MUST be recorded in one place. Restating it elsewhere produces copies that disagree, and the copy without a date is the one that is believed.

#### Scenario: Assumption stated as such

- **WHEN** documentation describes behaviour of an external service that has not been observed
- **THEN** it is marked as an assumption, with what would verify it

#### Scenario: Documentation contradicts the code

- **WHEN** a documented statement no longer matches the implementation
- **THEN** it is corrected rather than left standing

#### Scenario: A measured figure carries its date

- **WHEN** documentation states a measured value
- **THEN** the date of the measurement and the command that produced it are stated with it

#### Scenario: A measured figure is not restated

- **WHEN** a measured value is already recorded
- **THEN** other documents refer to that record rather than repeating the number
