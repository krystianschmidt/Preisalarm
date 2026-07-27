# data-persistence

## Purpose

The SQLite store shared by the app and the worker. Covers the five entities and their relationships, the connection contract (WAL, busy timeout, single shared connection), migration workflow, and the monetary-amount representation.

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

#### Scenario: Repeated measurement appends

- **WHEN** the same offer is measured on two separate runs
- **THEN** two price points exist for that product
- **AND** neither overwrites the other

#### Scenario: Price point retains the published title

- **WHEN** a price point is recorded
- **THEN** it carries the offer title exactly as the merchant published it

### Requirement: Match deduplication

The system SHALL record one match per product and offer source, updating it when the same offer is seen again rather than accumulating duplicates, so that a repeated offer does not re-enter the review queue on every run.

A match MUST carry the product, the merchant, the offer URL, a last-seen timestamp, and an accepted-or-rejected decision. Seeing a known offer again MUST update the last-seen timestamp and leave the decision intact.

#### Scenario: Known offer updates rather than duplicates

- **WHEN** an offer already recorded as a match for a product is encountered again
- **THEN** the existing match's last-seen timestamp is updated
- **AND** no second match row is created for that product and URL

#### Scenario: Rejected offer stays rejected

- **WHEN** an offer previously decided as rejected is encountered again
- **THEN** the recorded decision remains rejected

### Requirement: Review queue storage

The system SHALL persist unresolved matching decisions as review items, so that ambiguity survives a process restart and reaches the user rather than being lost.

A review item MUST carry the product, the candidate offer, the question to put to the user, an open-or-resolved status defaulting to open, and a creation timestamp.

#### Scenario: Review item persisted as open

- **WHEN** a review item is created for an ambiguous candidate
- **THEN** it is stored with open status and is retrievable as an outstanding question

#### Scenario: Resolved item leaves the queue

- **WHEN** a review item's status is set to resolved
- **THEN** it is no longer returned among outstanding questions

### Requirement: Alert history storage

The system SHALL record every alert it sends, so that a later run can tell whether a given price point has already been announced and avoid sending it again.

An alert MUST carry the product, the price point that triggered it, a sent-at timestamp, and the channel used.

#### Scenario: Sent alert recorded

- **WHEN** an alert is sent for a price point
- **THEN** a record exists linking that product and price point with a timestamp and channel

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
