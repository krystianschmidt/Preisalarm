## MODIFIED Requirements

### Requirement: Nothing is claimed about a run that is not recorded

The system SHALL present only what the records establish, and MUST NOT derive a worker's state from configuration.

A schedule says when a *running* worker would next act. Nothing in the stored records establishes that a worker is running, so a next-run time computed from the schedule is a claim about a process that may have stopped days ago — reassuring, plausible, and unfounded. The prototype displays exactly that.

Where no run has ever been recorded, the system MUST say so rather than presenting an unknown state as an inactive one or as a working one.

This extends to **figures aggregated from the records**. A sum over runs inherits every gap in the runs: work done before recording began, and work done outside a run entirely, are absent from it. Such a figure MUST therefore be presented as a lower bound together with the period it covers, and MUST NOT be subtracted from an allowance to imply a remainder. A total that silently under-reports is worse than no total, because it reads as headroom.

A run that recorded no counts MUST contribute nothing to such a total rather than contributing zero. An interrupted run spent work nobody counted; treating it as a zero would fold an unknown into the sum as though it were known, which is the same under-reporting one level down. The count of runs the total actually covers MUST therefore be reported with it, so a total drawn from few runs is not read as a total drawn from all of them.

#### Scenario: No next-run time asserted

- **WHEN** the worker's state is displayed
- **THEN** no next scheduled time is presented, because no record establishes that a worker is running

#### Scenario: No runs yet

- **WHEN** no run has ever been recorded
- **THEN** that is stated as such, rather than as a claim that automatic search is off or on

#### Scenario: A failed run is not shown as a successful one

- **WHEN** the most recent run completed with failures
- **THEN** the displayed state says so rather than reporting only that a run happened

#### Scenario: Secrets stay out of the record

- **WHEN** a failure message would contain a key, token or topic value
- **THEN** it is not stored, because a record is read on screen and kept indefinitely

#### Scenario: An aggregate carries the period it covers

- **WHEN** a total derived from the run records is displayed
- **THEN** the date from which runs have been recorded is displayed with it

#### Scenario: An aggregate is not turned into a remainder

- **WHEN** a total derived from the run records is displayed
- **THEN** it is not subtracted from an allowance to present what is left

#### Scenario: A run without counts is not counted as zero

- **WHEN** a total is derived and one of the runs recorded no counts
- **THEN** that run contributes nothing to the total and is not included in the count of runs it covers

#### Scenario: How many runs the total covers is stated

- **WHEN** a total derived from the run records is displayed
- **THEN** the number of runs it was drawn from is displayed with it
