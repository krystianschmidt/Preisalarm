# data-persistence

## Purpose

The SQLite store shared by the app and the worker. Covers the five product-side entities and their relationships, the worker's own run records, the connection contract (WAL, busy timeout, single shared connection), migration workflow, and the monetary-amount representation.

The shaping constraint is that the Next.js app and the `tsx` worker are separate OS processes sharing one file. Everything about the connection settings and the write patterns follows from that.

## Requirements

### Requirement: Concurrent access from two processes

The system SHALL open the SQLite database in a mode that permits the web application and the background worker to use the same file simultaneously.

Write-ahead logging MUST be enabled and a busy timeout MUST be set at connection time, so a reader arriving during a write waits rather than failing. These settings MUST be applied by the shared connection module itself, so no consumer can obtain a connection that lacks them.

#### Scenario: Connection enables write-ahead logging

- **WHEN** the database connection is opened
- **THEN** the journal mode is write-ahead logging
- **AND** a non-zero busy timeout is configured

#### Scenario: Reader and writer overlap

- **WHEN** one process holds a write transaction and another reads from the same database file
- **THEN** the read succeeds rather than failing with a locked-database error

#### Scenario: Consumers share one connection module

- **WHEN** any part of the system needs database access
- **THEN** it obtains the connection from the shared module rather than opening the file itself

### Requirement: Product storage

The system SHALL persist each tracked product with its full specification, so that the specification remains the single source of truth for search, matching, alerting and display.

A product record MUST carry the serialized specification, a title, a type, an alert threshold amount and scope, a currency, an active-or-paused status, and a creation timestamp. Status MUST default to active.

#### Scenario: Product persisted with its specification

- **WHEN** a validated specification is stored as a product
- **THEN** the record carries the serialized specification and is readable back as an equal specification

#### Scenario: Paused product excluded from active selection

- **WHEN** products are selected for a scheduled run and one product's status is paused
- **THEN** that product is not returned

### Requirement: Price history storage

The system SHALL record every accepted offer measurement as a price point, so that a product's price history accumulates over time.

A price point MUST carry the product it belongs to, a timestamp, the merchant, the offer URL, the price, the currency, and the offer title as published. Price points MUST be append-only — a new measurement of the same offer creates a new row rather than overwriting the previous one, because the sequence is the history.

**Append-only describes measurements, not sightings.** One observation of one offer is one row, however many search results it arrived in. A run that writes a row per sighting produces a history whose density reflects the number of search queries rather than the passage of time — and anything reading that history as a sequence of observations, from the chart's "is there enough history" test onward, is then reading a shape the world never had.

#### Scenario: Repeated measurement appends

- **WHEN** the same offer is measured on two separate runs
- **THEN** two price points exist for that product
- **AND** neither overwrites the other

#### Scenario: One observation is one row

- **WHEN** one run observes the same offer through several of a product's search queries
- **THEN** one price point exists for that observation

#### Scenario: Price point retains the published title

- **WHEN** a price point is recorded
- **THEN** it carries the offer title exactly as the merchant published it

### Requirement: Match deduplication

The system SHALL record one match per product and offer source, updating it when the same offer is seen again rather than accumulating duplicates, so that a repeated offer does not re-enter the review queue on every run.

A match MUST carry the product, the merchant, the offer URL, a last-seen timestamp, and an accepted-or-rejected decision. Seeing a known offer again MUST update the last-seen timestamp and leave the decision intact.

A match MAY additionally carry a bundle count, but **only one a user supplied** while answering a review. A count the resolver derived MUST NOT be stored here: it would be re-derived identically on the next run, and storing it would turn a derivation into configuration. Absent MUST mean "resolve it the usual way", never a default of one.

#### Scenario: Known offer updates rather than duplicates

- **WHEN** an offer already recorded as a match for a product is encountered again
- **THEN** the existing match's last-seen timestamp is updated
- **AND** no second match row is created for that product and URL

#### Scenario: Rejected offer stays rejected

- **WHEN** an offer previously decided as rejected is encountered again
- **THEN** the recorded decision remains rejected

#### Scenario: Only a user-supplied unit is stored

- **WHEN** an offer whose unit the resolver determined is recorded as a match
- **THEN** no bundle count is stored on it

### Requirement: Review queue storage

The system SHALL persist unresolved matching decisions as review items, so that ambiguity survives a process restart and reaches the user rather than being lost.

A review item MUST carry the product, the candidate offer, the question to put to the user, an open-or-resolved status defaulting to open, and a creation timestamp.

A review item MUST additionally carry the **structured classification reason** that caused it, and — once answered — the **decision** and the time it was made. The question text is prose written for a human and is not a reliable key: deciding whether a later uncertainty is "the same question" requires the machine-readable reason, and distinguishing a confirmation from a rejection requires more than an open-or-resolved flag. This codebase has already shipped one defect of exactly this shape, where a fixed reason string stood in for the real one and no test noticed.

An answer that wrote a price point or added a matching rule MUST be stored with a reference to what it created, so a reversal removes exactly those things. A reversal that identified them by re-deriving a match would be one coincidence away from deleting a measurement it did not create.

A stored reason that cannot be read — an older row, or a payload that no longer fits its rule — MUST be treated as absent rather than as an error. Such an item stays readable and answerable; it merely cannot be grouped.

#### Scenario: Review item persisted as open

- **WHEN** a review item is created for an ambiguous candidate
- **THEN** it is stored with open status and is retrievable as an outstanding question

#### Scenario: Structured reason stored alongside the question

- **WHEN** a review item is created
- **THEN** the stored item carries the classification reason in a form that can be compared, not only the German question text

#### Scenario: Resolved item leaves the queue

- **WHEN** a review item's status is set to resolved
- **THEN** it is no longer returned among outstanding questions

#### Scenario: Answer recorded with the item

- **WHEN** a review item is answered
- **THEN** the stored item carries which decision was made and when

#### Scenario: What the answer created is recorded

- **WHEN** a confirmation writes a price point or adds a matching rule
- **THEN** the stored item references them, so a reversal can remove exactly those

#### Scenario: Decision survives a restart

- **WHEN** an answered review item is read after the process restarts
- **THEN** its decision and reason are readable, so a later run can suppress the same question

#### Scenario: Unreadable reason is not an error

- **WHEN** a review item's stored reason cannot be interpreted
- **THEN** it is treated as having none, and the item remains readable and answerable

### Requirement: Alert history storage

The system SHALL record every alert it sends, so that a later run can tell whether a given price point has already been announced and avoid sending it again, and so that what was announced can be reviewed afterwards.

An alert MUST carry the product, the price point that triggered it, a sent-at timestamp, and the channel used.

An alert MUST additionally carry **the values the decision compared**: the threshold amount, the basis both sides shared, the value compared against that threshold, and the desired quantity. Everything else about the alert is immutable — the price point is a measurement, the timestamp is a fact — but all four of these live in the product's specification and can be edited at any time. Without a stored copy, the record can only be explained by reading configuration that may since have changed, which turns a history into a guess.

They are stored as raw values, not as formatted text and not as a delta: the delta is derived from two of them, and a formatted amount cannot be re-rendered on a different basis.

Any of these MAY be absent on records written before they were captured. Absent MUST mean absent: nothing may substitute the product's current specification in their place. A partially present set MUST be treated as absent — a preserved amount labelled from today's quantity is a different claim about money than the one that was made.

#### Scenario: Sent alert recorded

- **WHEN** an alert is sent for a price point
- **THEN** a record exists linking that product and price point with a timestamp and channel

#### Scenario: Deciding comparison stored with the alert

- **WHEN** an alert is recorded
- **THEN** it carries the threshold amount, the basis, the compared value and the quantity that the decision used

#### Scenario: An older record without a comparison stays readable

- **WHEN** an alert recorded before these values were stored is read
- **THEN** it is returned with no comparison rather than with values taken from the product's current specification

#### Scenario: A partial record is treated as absent

- **WHEN** an alert carries some but not all of the comparison values
- **THEN** it is read as having no comparison rather than being completed from the product

#### Scenario: Prior alert discoverable before sending

- **WHEN** the system checks whether a product has already been alerted for a given price point
- **THEN** the stored alert history answers the question without inspecting any external service

### Requirement: Monetary amounts stored as integer minor units

The system SHALL store every persisted monetary amount as an integer number of minor currency units, never as a floating-point number, so that stored values are exact and comparisons at a threshold boundary are decidable.

Derived per-unit values MUST NOT be persisted; they are computed from the stored amount at the point of comparison and retain full precision there.

#### Scenario: Amount stored exactly

- **WHEN** a price of 498.00 € is stored
- **THEN** the stored value is the integer 49800
- **AND** reading it back yields exactly 498.00 €

#### Scenario: Amount with minor units stored exactly

- **WHEN** a price of 268.99 € is stored and read back
- **THEN** the result equals 268.99 € with no representational drift

#### Scenario: Per-unit value not persisted

- **WHEN** an offer covering four items is recorded
- **THEN** the stored amount is the offer's own price and no per-unit amount is written to storage

### Requirement: Migration workflow

The system SHALL manage schema changes through generated, committed migration files rather than by mutating the database in place, so that the schema can be recreated from the repository alone.

Applying all migrations to an empty database MUST produce the complete schema. Migration files MUST be committed to version control.

#### Scenario: Schema recreated from an empty database

- **WHEN** all migrations are applied to a database file that does not yet exist
- **THEN** every table required by the system exists afterwards

#### Scenario: Reapplying migrations is safe

- **WHEN** migrations are applied to a database that is already fully migrated
- **THEN** the operation completes without error and the schema is unchanged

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
