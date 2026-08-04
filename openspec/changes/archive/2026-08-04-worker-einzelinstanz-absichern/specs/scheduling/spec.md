## ADDED Requirements

### Requirement: One live worker owns a database

The system SHALL allow at most one live worker process to own a given SQLite database, whether the process was started for scheduled operation or for a single run.

Ownership MUST be established before the worker recovers unfinished runs, opens a new run, registers a schedule, or invokes the pipeline. A contender that cannot establish ownership MUST report the conflict in German, exit with a failing status, and MUST NOT spend search quota or change run records.

Ownership left by a process proven no longer to exist SHALL be reclaimable. The system MUST NOT reclaim ownership merely because it is old or because owner liveness is ambiguous. Ownership records and reports MUST NOT contain a credential, token, notification topic, or other environment value.

The owning scheduled process SHALL retain ownership between ticks. The existing per-process overlap guard SHALL remain responsible for a tick arriving while that owner's run is still in progress.

#### Scenario: First scheduled worker owns the database

- **WHEN** a scheduled worker starts for a database with no live owner
- **THEN** it establishes ownership before recovering runs or registering its schedule

#### Scenario: Single-run mode uses the same exclusion

- **WHEN** a single-run worker starts while another worker owns the database
- **THEN** it refuses to run and exits with a failing status

#### Scenario: Live contender changes nothing

- **WHEN** a second worker finds that the recorded owner is still alive
- **THEN** it reports the conflict without recovering runs, opening a run, scheduling work, or invoking the pipeline

#### Scenario: Dead owner is reclaimed

- **WHEN** the recorded owner process is proven not to exist
- **THEN** a new worker atomically replaces that ownership and may continue startup

#### Scenario: Ambiguous owner fails closed

- **WHEN** the system cannot determine that the recorded owner process is gone
- **THEN** it keeps the existing ownership and refuses the contender

#### Scenario: Normal completion releases ownership

- **WHEN** a single-run worker completes and exits normally
- **THEN** a later worker can establish ownership of the same database

#### Scenario: Handled shutdown releases ownership

- **WHEN** the scheduled worker handles a shutdown signal
- **THEN** it releases its ownership before closing the database and exiting

#### Scenario: Old cleanup cannot release a successor

- **WHEN** an obsolete ownership handle attempts cleanup after its claim was replaced
- **THEN** the successor's ownership remains intact

#### Scenario: Cron ticks remain guarded inside the owner

- **WHEN** a scheduled tick arrives while the owning process already has a run in progress
- **THEN** the tick is skipped and reported under the existing overlap rule

#### Scenario: Ownership reveals no secrets

- **WHEN** ownership is stored or a conflict is reported
- **THEN** no environment value or provider credential is stored or printed
