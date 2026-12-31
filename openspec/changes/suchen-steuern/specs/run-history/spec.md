## ADDED Requirements

### Requirement: Only recorded facts are presented

The system SHALL present only what the records establish, and MUST NOT derive a worker's state from configuration.

The next search and whether a worker is running come from the worker's own report, never from the schedule. Where no run has ever been recorded, the system MUST say so.

A figure aggregated from runs MUST be shown with the runs it was drawn from, and MUST NOT be subtracted from an allowance. A run that recorded no counts contributes nothing to it and is not counted among them.

#### Scenario: No runs yet

- **WHEN** no run has ever been recorded
- **THEN** that is stated as such, rather than as a claim that automatic search is off or on

#### Scenario: A failed run is not shown as a successful one

- **WHEN** the most recent run completed with failures
- **THEN** the displayed state says so rather than reporting only that a run happened

#### Scenario: Secrets stay out of the record

- **WHEN** a failure message would contain a key, token or topic value
- **THEN** it is not stored

#### Scenario: A run without counts is not counted as zero

- **WHEN** a total is derived and one of the runs recorded no counts
- **THEN** that run contributes nothing to the total and is not included in the count of runs it covers

### Requirement: A run says what started it

The system SHALL record whether a run was scheduled or requested, and the run history MUST show it. A run with one product and one search is otherwise read as a scheduled run that lost the others.

#### Scenario: Requested search in the history

- **WHEN** a search was requested by hand
- **THEN** its entry says so

## REMOVED Requirements

### Requirement: Nothing is claimed about a run that is not recorded

**Reason**: It forbade naming the next search and the remaining allowance, because nothing knew them. The worker reports the one and the provider the other.
**Migration**: „Only recorded facts are presented“ keeps what still holds.
