## ADDED Requirements

### Requirement: A late start does not lose the run

The system SHALL carry out a scheduled run even if its moment is noticed late, however late that is. A host that was asleep or busy, or a corrected clock, must not cost a day's price without a word in the record.

Of several planned times that passed unnoticed only the latest SHALL be made up, so that catching up never costs more searches than planned. A run made up this way MUST state when it was planned.

#### Scenario: The host was asleep at the planned time

- **WHEN** the worker is frozen at the planned time and continues later
- **THEN** the run starts then, and its report names the time it was planned for

#### Scenario: Several times were missed

- **WHEN** more than one planned time has passed before the worker continues
- **THEN** one run starts, not one for each
