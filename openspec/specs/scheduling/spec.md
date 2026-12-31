# scheduling

## Purpose

Running the pipeline unattended: a process of its own, on a configurable schedule, that reports what every run did. Covers the separation from the web application, single-run mode, the run report, overlap prevention between and within processes, startup validation and shutdown.

The run report is the substance. The pipeline deliberately collects failures instead of throwing, on the grounds that a background run has nobody watching — and that reasoning only holds if something reads the summary. A worker that discarded it would turn careful error collection into a quieter form of swallowing, one that additionally looks deliberate.

The schedule is the search budget's main lever: how often a product is checked is how fast an allowance of 250 searches a month is spent, which is why it is configuration rather than code.

## Requirements

### Requirement: The pipeline runs unattended on a schedule

The system SHALL run the pipeline periodically in a process of its own, separate from the web application.

The worker MUST NOT run inside the Next.js process: a scheduled job tied to a request lifecycle stops when nothing is being requested, which is precisely when a background watcher should be working.

The schedule MUST be configurable without editing code, because how often a product is checked is also how fast the search budget is spent.

#### Scenario: Scheduled run

- **WHEN** the configured time arrives
- **THEN** the pipeline runs for every active product

#### Scenario: Schedule taken from configuration

- **WHEN** a schedule is configured in the environment
- **THEN** it is used in place of the default

#### Scenario: Invalid schedule

- **WHEN** the configured schedule is not a valid expression
- **THEN** the worker refuses to start and names the offending value

### Requirement: A single run can be triggered without waiting

The system SHALL support running the pipeline exactly once and then exiting, so a run can be triggered deliberately rather than by waiting for a scheduled time.

This is the primary way a change to the pipeline is exercised against real data, and the way a user checks their products on demand.

#### Scenario: Single run requested

- **WHEN** the worker is started in single-run mode
- **THEN** it runs the pipeline once, reports, and exits

#### Scenario: Single run does not schedule

- **WHEN** a single run finishes
- **THEN** no further run is scheduled and the process does not stay alive

#### Scenario: Exit reflects the outcome

- **WHEN** a single run completes with failures
- **THEN** the process exit status distinguishes that from a clean run

### Requirement: Every run reports what it did

The system SHALL report the pipeline's run summary after every run: searches used, offers seen, records created, and every failure with the product and query it belongs to.

The pipeline deliberately collects failures instead of throwing, on the grounds that a background run has nobody watching. That reasoning holds only if something reads the summary — a worker that discards it turns careful error collection into a quieter form of swallowing.

Printing is not enough on its own. A terminal is closed, and a worker started by a service manager writes to a log nobody opens; in both cases the summary is produced carefully and lost. The report MUST therefore also be **recorded**, so the outcome survives the process that produced it. The printed and the recorded form MUST come from the same value.

#### Scenario: Successful run reported

- **WHEN** a run completes
- **THEN** the report states searches used, offers seen and records created

#### Scenario: Failures are named

- **WHEN** a run completes with failures
- **THEN** each failure is reported with its product and, where applicable, its query

#### Scenario: Empty run distinguishable from a failed one

- **WHEN** a run finds nothing at all
- **THEN** the report shows searches were spent and nothing was found, rather than resembling a run that never started

#### Scenario: A run that failed is never called a clean empty one

- **WHEN** a run finds nothing because every query failed
- **THEN** the report does not present the empty result as an unremarkable outcome, because the failures are the outcome

#### Scenario: Truncated run says so

- **WHEN** a run stops because the search budget was exhausted
- **THEN** the report states that and names the products left unprocessed

#### Scenario: The outcome survives the process

- **WHEN** a run completes and the worker process ends
- **THEN** what the run did is still available afterwards, without reading the process output

#### Scenario: Printed and recorded agree

- **WHEN** a run's outcome is both printed and recorded
- **THEN** the two describe the same run identically, because both derive from one value

### Requirement: Runs never overlap

The system SHALL NOT start a run while a previous one is still in progress.

A run that outlives its interval would otherwise double-spend the search budget, race on review-item deduplication, and risk alerting twice for the same price point. A skipped tick MUST be reported rather than passed over in silence, because repeated skips mean the schedule is too tight for the work.

#### Scenario: Tick arrives during a run

- **WHEN** the scheduled time arrives while a run is still in progress
- **THEN** no second run starts

#### Scenario: Skipped tick is visible

- **WHEN** a tick is skipped because a run was in progress
- **THEN** the skip is reported

#### Scenario: Next tick runs normally

- **WHEN** a run finishes before the following tick
- **THEN** that tick starts a run as usual

#### Scenario: A failed run releases the lock

- **WHEN** a run ends with an error
- **THEN** the next tick is able to start a run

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

### Requirement: Configuration is validated at startup

The system SHALL check its configuration when it starts and refuse to start on something it cannot work with, rather than discovering the problem on each scheduled run.

A worker that starts happily and then fails silently every night is worse than one that refuses to start: the first looks like it is working.

A missing search credential MUST be loud but MUST NOT be fatal — the worker may legitimately be started before it is fully configured. An unopenable database is fatal, because nothing can be done at all.

Startup is also where a run left unfinished by a previous process is closed. It MUST happen before any run is scheduled, because it is the one moment at which nothing else is in flight.

#### Scenario: Missing search credentials

- **WHEN** the worker starts without the search provider configured
- **THEN** it reports clearly that runs will fail, rather than starting as if nothing were wrong

#### Scenario: Database unreachable

- **WHEN** the database cannot be opened at startup
- **THEN** the worker reports it and does not schedule runs

#### Scenario: Secrets stay out of the report

- **WHEN** any configuration problem is reported
- **THEN** no key, token or topic value appears in the output

#### Scenario: Unfinished run from a previous process closed

- **WHEN** the worker starts and a run record from an earlier process is still open
- **THEN** it is closed as interrupted before anything is scheduled

### Requirement: Shutdown is clean

The system SHALL respond to an interrupt by stopping predictably: no new run is started, and the database connection is closed.

The worker shares one SQLite file with the web application, so a process killed mid-write is the situation write-ahead logging exists to survive — but leaving it to chance is not a plan.

An interrupt during a run leaves that run's record open. This is deliberate and MUST NOT be papered over by marking it complete on the way out: the run did not finish, and the next startup is what settles it. Closing it as complete during shutdown would record work that was not done.

#### Scenario: Interrupt while idle

- **WHEN** the worker is interrupted between runs
- **THEN** it stops without starting another run and closes the database

#### Scenario: Interrupt during a run

- **WHEN** the worker is interrupted during a run
- **THEN** it does not begin any further product and shuts down

#### Scenario: Shutdown is reported

- **WHEN** the worker shuts down
- **THEN** it says so, so a stopped worker is distinguishable from a crashed one

#### Scenario: An interrupted run is not recorded as finished

- **WHEN** the worker is interrupted during a run
- **THEN** that run's record is not completed as though the run had finished
