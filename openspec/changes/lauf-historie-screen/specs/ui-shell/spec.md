## MODIFIED Requirements

### Requirement: Worker status indicator

The system SHALL display the background worker's state in the shell, so the user can tell whether the data on screen is being kept current.

The indicator MUST report only what the run records establish. It MUST NOT display a fabricated last-run time, and it MUST NOT display a next-run time: the schedule says when a *running* worker would next act, and nothing the shell can read establishes that a worker is running.

It MUST NOT assert that automatic search is inactive either. That was correct while no worker existed; a fixed string saying so is now shown while the worker is running, which is the same fabrication in the opposite direction — and harder to notice, because an understatement reads as caution rather than as a claim.

Where nothing is recorded, the indicator MUST say that nothing is recorded.

Where the last run failed or was interrupted, the indicator MUST say so rather than reporting only that a run happened. A run that spent its searches and failed every query is worse news than no run at all, and must not read as better.

The indicator reports one run out of however many exist, which is enough to notice a problem and not enough to understand one. It MUST therefore lead to where the recorded runs can be read. An indicator that reports a symptom and offers nowhere to look is the same dead end as an action that cannot be carried out.

That way in MUST NOT be offered where there is nothing behind it. When no run has been recorded, or the records cannot be read, the indicator states so and leads nowhere — a link from "nothing has run yet" to an empty screen is an offer with no content, and offering it is the same defect as withholding one that works.

#### Scenario: No run ever recorded

- **WHEN** the shell renders and no run has ever been recorded
- **THEN** the indicator states that nothing has run yet
- **AND** no invented "last checked" timestamp is shown

#### Scenario: Last run known

- **WHEN** a previous run has been recorded
- **THEN** the indicator shows when it happened

#### Scenario: Failed run visible

- **WHEN** the most recent recorded run ended with failures
- **THEN** the indicator says so rather than presenting it as a normal run

#### Scenario: Interrupted run visible

- **WHEN** the most recent recorded run was interrupted
- **THEN** the indicator says so, so a worker that stopped mid-run is not read as one that finished

#### Scenario: No next-run claim

- **WHEN** the indicator renders
- **THEN** it makes no statement about when the next run will happen

#### Scenario: The indicator leads to the records

- **WHEN** at least one run has been recorded
- **THEN** the indicator leads to where the recorded runs can be read

#### Scenario: No way in where there is nothing to see

- **WHEN** no run has been recorded, or the records cannot be read
- **THEN** the indicator offers no link

#### Scenario: Unreadable records do not break the shell

- **WHEN** the run records cannot be read
- **THEN** the indicator reports an unknown state and every screen still renders
