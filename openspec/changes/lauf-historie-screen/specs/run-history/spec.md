## MODIFIED Requirements

### Requirement: Each failure is recorded on its own

The system SHALL record every failure of a run individually, with the product it belongs to and the query where one applies.

The valuable question is not "did something fail" but "which product fails every night". That cannot be answered by prose in a column: it needs one row per failure, so failures can be counted, grouped and compared across runs. Storing the formatted report instead and parsing it back is a defect shape this project has shipped once already.

The product's title MUST be recorded with the failure, not only a reference to the product. A failure often concerns a product that was afterwards deleted, and a record that cannot name what failed is barely a record.

**Recording it is not enough.** A question that can be answered and never is has the same practical value as one that cannot — the records were normalised for a purpose, and until something establishes recurrence, the shape is paid for and unused. Some surface MUST therefore make recurrence available; storing failures in a countable form while every reader shows only the newest run leaves the reader unable to tell a product that failed once from one that fails nightly.

#### Scenario: Failures recorded separately

- **WHEN** a run completes with several failures
- **THEN** each is recorded on its own, with its product and, where applicable, its query

#### Scenario: Recurrence is answerable

- **WHEN** the same product has failed on several runs
- **THEN** that can be established from the records without parsing any report text

#### Scenario: Recurrence is actually established somewhere

- **WHEN** failures have accumulated across runs
- **THEN** some surface reports how often each product has failed, rather than only what failed most recently

#### Scenario: A failure outlives its product

- **WHEN** the product a recorded failure refers to is deleted
- **THEN** the failure still names which product it concerned
