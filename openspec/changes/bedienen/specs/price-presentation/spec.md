## ADDED Requirements

### Requirement: A condition is named only where somebody stated it

The system SHALL call an offer used or new only where its title or the provider says so, in messages as well as in files.

Most listings say nothing about it. Silence is no promise that something is new.

#### Scenario: Title says used

- **WHEN** an offer is called „Bosch Akkuschrauber, gebraucht“ and the provider marks nothing
- **THEN** it is shown as used

#### Scenario: Nobody says anything

- **WHEN** neither title nor provider names a condition
- **THEN** none is stated
