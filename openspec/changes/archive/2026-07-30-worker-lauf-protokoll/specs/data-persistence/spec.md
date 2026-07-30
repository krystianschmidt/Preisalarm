## ADDED Requirements

### Requirement: Run record storage

The system SHALL store one record per pipeline run, carrying when it started, when it finished, how it ended, and the counts the run produced.

An unfinished run MUST be representable: a record with a start and no ending is what a crashed or killed run leaves behind, and it is the only evidence such a run produces at all.

How a run ended MUST be an explicit value — completed, or interrupted — rather than inferred from whether a finish time is present. Absence answers "did it finish"; it does not answer "why not", and the two are different questions with different consequences on screen.

#### Scenario: Run recorded from the start

- **WHEN** a run begins
- **THEN** a record exists with its start time and no ending

#### Scenario: Completion fills in the same record

- **WHEN** a run finishes
- **THEN** its record carries the finish time, the outcome and the counts

#### Scenario: Interrupted state is stored, not derived

- **WHEN** a run is found to have been interrupted
- **THEN** that is recorded as a value on the run, not left to be inferred from a missing finish time

#### Scenario: Runs survive independently of products

- **WHEN** a product is deleted
- **THEN** the runs that processed it are unaffected, because a run is a fact about the worker rather than about a product

### Requirement: Run failure storage

The system SHALL store each failure of a run as its own record, referencing the run and carrying the product it concerned, the query where one applies, and the message.

One row per failure, not a serialized list: the question worth asking is how often a given product fails, which requires failures to be counted and grouped. A stored report that has to be parsed back to answer it is the defect shape this project has already shipped once.

The product's title MUST be stored on the failure alongside any reference to the product, so a failure remains readable after the product is gone.

Failures MUST be removed with their run if the run is ever removed, and MUST NOT be removed when the product they name is deleted.

#### Scenario: Failure stored individually

- **WHEN** a run records several failures
- **THEN** each exists as its own record referencing that run

#### Scenario: Failure remains readable after the product is deleted

- **WHEN** the product a failure concerned is deleted
- **THEN** the failure still names it and is still readable

#### Scenario: Failures follow their run

- **WHEN** a run record is deleted
- **THEN** its failures are removed with it

#### Scenario: No secret in a stored message

- **WHEN** a failure message would carry a credential or topic value
- **THEN** it is not stored, because records are displayed and kept indefinitely
