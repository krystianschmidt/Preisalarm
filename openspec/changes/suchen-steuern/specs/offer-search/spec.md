## ADDED Requirements

### Requirement: The remaining allowance is asked for

The system SHALL ask the provider how many searches are left: at start, after each run and every six hours. The question is free and does not count.

An answer that cannot be read, or none at all, MUST leave the stored one standing with its own time, and MUST NOT count as a failure of a run.

#### Scenario: Asked after a run

- **WHEN** a run has finished
- **THEN** the stored allowance is brought up to date

#### Scenario: No answer

- **WHEN** the provider does not answer
- **THEN** the previous figures stay, with the time they are from
