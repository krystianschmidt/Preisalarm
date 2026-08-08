## MODIFIED Requirements

### Requirement: One live worker owns a database

The system SHALL allow at most one live worker process to own a given SQLite database, whether the process was started for scheduled operation or for a single run.

Ownership MUST be established before the worker recovers unfinished runs, opens a new run, registers a schedule, or invokes the pipeline. A contender that cannot establish ownership MUST report the conflict in German, exit with a failing status, and MUST NOT spend search quota or change run records.

Exclusion SHALL rest on a mechanism the operating system releases when the owning process ends, however it ends. It MUST NOT be decided by inspecting a recorded process identifier. A process identifier is unique only within its own namespace, so a restarted worker in a fresh namespace can hold the same identifier its predecessor recorded — and would then read its predecessor's abandoned claim as a live owner and refuse to start forever. The recorded owner details remain, but they describe the owner in the conflict report; they do not decide the conflict.

Ownership left by a process that has ended SHALL therefore be reclaimable without a recovery step, an age threshold, or manual intervention in the database. The system MUST NOT reclaim ownership because a claim is old, and MUST NOT treat a matching process identifier as evidence that a claim is live. Where the exclusion mechanism itself cannot be evaluated, the system MUST fail closed and refuse the contender: refusing one startup is recoverable, two workers spending quota against one database is not.

The owning scheduled process SHALL retain ownership between ticks. The existing per-process overlap guard SHALL remain responsible for a tick arriving while that owner's run is still in progress.

Ownership records and reports MUST NOT contain a credential, token, notification topic, or other environment value.

#### Scenario: First scheduled worker owns the database

- **WHEN** a scheduled worker starts for a database with no live owner
- **THEN** it establishes ownership before recovering runs or registering its schedule

#### Scenario: Single-run mode uses the same exclusion

- **WHEN** a single-run worker starts while another worker owns the database
- **THEN** it refuses to run and exits with a failing status

#### Scenario: Live contender changes nothing

- **WHEN** a second worker finds that the database is still owned by a live process
- **THEN** it reports the conflict without recovering runs, opening a run, scheduling work, or invoking the pipeline

#### Scenario: Ownership left by an ended process is reclaimed

- **WHEN** a worker starts after the previous owner ended without releasing its claim
- **THEN** it establishes ownership and continues startup

#### Scenario: A reused process identifier is not evidence of life

- **WHEN** a worker starts in a fresh process namespace and carries the same process identifier recorded by an abandoned claim
- **THEN** it establishes ownership rather than reading the abandoned claim as a live owner

#### Scenario: Unusable exclusion mechanism fails closed

- **WHEN** the worker cannot evaluate whether the database is owned
- **THEN** it refuses to start and reports why, rather than assuming it is free

#### Scenario: Normal completion releases ownership

- **WHEN** a single-run worker completes and exits normally
- **THEN** a later worker can establish ownership of the same database

#### Scenario: Handled shutdown releases ownership

- **WHEN** the scheduled worker handles a shutdown signal
- **THEN** it releases its ownership before closing the database and exiting

#### Scenario: Unhandled termination releases ownership

- **WHEN** the owning worker is terminated without running any shutdown handler
- **THEN** a worker started afterwards can establish ownership without manual intervention

#### Scenario: Old cleanup cannot release a successor

- **WHEN** an obsolete ownership handle attempts cleanup after its claim was replaced
- **THEN** the successor's ownership remains intact

#### Scenario: Cron ticks remain guarded inside the owner

- **WHEN** a scheduled tick arrives while the owning process already has a run in progress
- **THEN** the tick is skipped and reported under the existing overlap rule

#### Scenario: Ownership reveals no secrets

- **WHEN** ownership is stored or a conflict is reported
- **THEN** no environment value or provider credential is stored or printed

## ADDED Requirements

### Requirement: Startup states the time zone its schedule runs in

The system SHALL report, when it starts, the time zone in which it interprets its schedule, alongside the schedule itself.

The schedule is written as a local hour. Where the process's clock is not the operator's clock — which is the normal case once the worker runs in a container — the same expression means a different time, and nothing fails to reveal it. The startup output is already where the schedule is stated, so it is where the missing half belongs.

#### Scenario: Startup names schedule and time zone together

- **WHEN** the worker starts
- **THEN** its startup output states both the schedule expression and the time zone it is interpreted in
