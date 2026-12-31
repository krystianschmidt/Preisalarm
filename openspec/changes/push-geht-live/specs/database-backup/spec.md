## ADDED Requirements

### Requirement: The database is copied without anybody asking

The system SHALL copy the database at every start of the stack and once every night, while the web application and the worker keep running, and SHALL keep each copy for two weeks.

A copy MUST hold one consistent state and be a single file that can take the place of the original. It MUST get its final name only after it has been written completely and read back, because an unfinished copy that looks finished is found out on the day it is needed.

#### Scenario: Nightly copy

- **WHEN** it is half past two at night in the configured time zone
- **THEN** a new copy lies beside the database, named after the date and time

#### Scenario: Something is being written meanwhile

- **WHEN** a copy is made while a write is in progress
- **THEN** it holds the state from before that write, and the write goes on undisturbed

#### Scenario: A copy is interrupted

- **WHEN** the process ends in the middle of a copy
- **THEN** no file remains that looks like a finished one, and the next copy removes what is left of it

#### Scenario: Copies become old

- **WHEN** a new copy has been completed
- **THEN** the system's own copies older than two weeks are deleted, and no other file in that folder is

#### Scenario: No new copy can be made

- **WHEN** a copy fails
- **THEN** the existing ones stay, whatever their age, and the service reports itself unhealthy once the newest is older than 26 hours

### Requirement: A schema change is preceded by a copy

The system SHALL copy the database before it applies a schema change to existing data, and MUST NOT apply the change if the copy cannot be made. Updates arrive unattended, so nobody is there to think of it.

#### Scenario: An update changes the schema

- **WHEN** a version with a pending schema change starts over an existing database
- **THEN** a copy recognisable as the one from before the update exists before the change is applied

#### Scenario: The copy fails

- **WHEN** that copy cannot be written
- **THEN** the schema stays as it was and the start fails with the reason

#### Scenario: Nothing to lose

- **WHEN** the database is empty or its schema is current
- **THEN** no such copy is made

### Requirement: The way back is documented and proven

The delivery SHALL describe how a copy is put back, and the check that precedes every publication SHALL carry out those steps.

#### Scenario: Restoring after a schema change

- **WHEN** a copy from before a schema change is put back under the newer version
- **THEN** the change is applied to it again and the data of that time is there
