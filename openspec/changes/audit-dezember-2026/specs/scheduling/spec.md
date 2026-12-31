## MODIFIED Requirements

### Requirement: Shutdown is clean

The system SHALL respond to an interrupt by stopping predictably: no new run is started, a run in progress ends after the product in hand, and the database connection is closed.

The product in hand MUST be finished. Stopped in the middle, it leaves prices behind that nobody compared with the target, and an alert that was due never goes out. No further product is begun.

The run's record is then settled as interrupted, by the worker itself and without counts. The run did not do what a run does, and its figures would read as what a whole one found. It MUST NOT be recorded as complete.

A second interrupt MUST end the process at once. Nothing can then say what state the run was in, so its record stays open and the next startup settles it.

The worker shares one SQLite file with the web application, so a process killed mid-write is the situation write-ahead logging exists to survive — but leaving it to chance is not a plan.

#### Scenario: Interrupt while idle

- **WHEN** the worker is interrupted between runs
- **THEN** it stops without starting another run and closes the database

#### Scenario: Interrupt during a run

- **WHEN** the worker is interrupted while the second of five products is being processed
- **THEN** the second product is finished, including the decision about its alert
- **AND** the worker begins none of the remaining three and shuts down

#### Scenario: Shutdown is reported

- **WHEN** the worker shuts down
- **THEN** it says so, so a stopped worker is distinguishable from a crashed one

#### Scenario: An interrupted run is not recorded as finished

- **WHEN** the worker is interrupted during a run
- **THEN** that run is recorded as interrupted and carries no counts

#### Scenario: Second interrupt

- **WHEN** the worker is interrupted again while it finishes the product in hand
- **THEN** it ends at once with a failing status
- **AND** the run's record is still open and is settled by the next startup
