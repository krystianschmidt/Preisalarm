## MODIFIED Requirements

### Requirement: Test coverage is measured, not assumed

The system SHALL measure test coverage and make the result visible, so that a large number of passing tests is not mistaken for a well-covered surface.

Coverage MUST be reported per module. Modules whose coverage is materially below the rest MUST be identified explicitly rather than averaged away in a single figure.

The measurement MUST cover what tests are responsible for. A module MAY be excluded only where something else establishes that it works, and that something else MUST be named where the exclusion is declared. Excluding a module because its figure is inconvenient is forbidden: a total dragged down by code nobody intends to unit-test cannot distinguish a gap from a decision, so the reader learns nothing from it moving.

Where the something else is a **manual walk against seeded data**, the seed MUST produce the states being claimed as verified. An exclusion justified by a walk that cannot reach a branch is justified by a check that does not happen — and it is the weakest kind of unverified claim, because it reads as a decision rather than as a gap. A branch a screen was built to handle and the seed cannot produce MUST therefore be recorded as unverified, or the seed MUST be extended to reach it.

Such a seed MUST also **say what it produced**. Its output is the index to the walk: a walker who does not know which states are present cannot tell a state that renders wrongly from one that is simply absent. A summary that under-reports what was seeded is worse than none, for the same reason as any other total drawn from a subset.

A seeded state MUST NOT arrive with unrelated states it was not meant to carry. A product seeded to exercise a price basis whose offers also read as needing review leaves the walker unable to tell which of the two the screen is reacting to — and the noise is indistinguishable from the defect being looked for.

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

#### Scenario: A walk-based exclusion is backed by reachable states

- **WHEN** an exclusion rests on a manual walk against seeded data
- **THEN** the seed produces every state that walk is claimed to verify

#### Scenario: An unreachable branch is recorded rather than assumed covered

- **WHEN** a branch a screen handles cannot be reached from the seeded data
- **THEN** it is recorded as unverified rather than counted as covered by the walk

#### Scenario: The seed reports what it produced

- **WHEN** seeded data is generated
- **THEN** what it contains is stated, so a walker knows which states to look for

#### Scenario: The seed's own summary does not under-report

- **WHEN** the seed states how much it produced
- **THEN** the figure covers everything it wrote, not a subset of it

#### Scenario: A seeded state arrives without unrelated ones

- **WHEN** data is seeded to exercise one state
- **THEN** it does not also present a second, unintended state on the same surface

### Requirement: Documented claims are marked verified or assumed

The system SHALL distinguish, in its documentation, statements checked against reality from statements that are still assumptions.

This project already carries assumptions that look like facts — an unverified provider field mapping and price-plausibility constants with no data behind them. Any documentation claim about external behaviour MUST carry that distinction, so a reader can tell what is known from what is merely written down.

A verified claim about a **measured value** MUST carry the date it was measured and the command that produced it. Such a claim is true on the day it is written and decays without anything failing: the code moves, nothing re-measures, and a bare number gives a reader no way to suspect it. The date is what makes staleness visible rather than silent.

A measured value MUST be recorded in one place. Restating it elsewhere produces copies that disagree, and the copy without a date is the one that is believed.

Where documentation records something as **blocked**, it MUST name what actually blocks it. Attributing a gap to a missing credential that would not remove it turns a piece of work into something nobody will attempt, because it appears to be waiting on someone else. A wrong cause is worse than no cause: no cause invites investigation, and a plausible wrong one ends it.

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

#### Scenario: A blocker is the actual blocker

- **WHEN** documentation records work as blocked
- **THEN** what it names as the blocker is what removing would unblock it

#### Scenario: Two blockers are not conflated

- **WHEN** one gap is blocked by a credential and another is not
- **THEN** they are recorded separately rather than under the credential
