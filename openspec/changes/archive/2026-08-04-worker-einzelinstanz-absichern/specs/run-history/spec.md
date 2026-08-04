## ADDED Requirements

### Requirement: Startup recovery requires exclusive worker ownership

The system SHALL recover unfinished run records only after it has established that no other live worker owns the database.

An open run belonging to a live owner MUST remain open. A contending process that is refused ownership MUST NOT mark that run interrupted or otherwise change any run or failure record. After ownership left by a dead process has been atomically reclaimed, the new owner SHALL settle unfinished records before starting or scheduling new work.

This ordering, rather than the age of a run, establishes that the process which could still complete it is gone.

#### Scenario: Live owner's run remains open

- **WHEN** a second worker starts while the current owner has an unfinished run
- **THEN** the second worker is refused and the unfinished run remains unchanged

#### Scenario: Refused startup performs no recovery

- **WHEN** worker ownership cannot be established
- **THEN** no run or run-failure record is inserted, updated, or deleted

#### Scenario: Dead owner's run is recovered

- **WHEN** a new worker reclaims ownership from a process proven not to exist
- **THEN** unfinished run records are marked interrupted before any new work starts

#### Scenario: Recovery still ignores age

- **WHEN** an unfinished run is old but its owner is still alive or owner liveness is ambiguous
- **THEN** elapsed time alone does not cause that run to be settled
