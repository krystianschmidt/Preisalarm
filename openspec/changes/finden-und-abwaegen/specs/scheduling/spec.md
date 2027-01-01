## ADDED Requirements

### Requirement: Reading and looking up are requests like a search

The system SHALL take requests to have the assistant read a product's offers again, to open the pages behind its questions, and to look up tests and shops for one model. It MUST treat them like a search from the application: one at a time, answered in every case, and not twice while the first is open.

The worker is the only process that holds the search key and the only one that spends searches. Which of its tasks is at hand MUST be part of what it reports.

#### Scenario: The description was changed

- **WHEN** a product is edited in a way that concerns what the assistant reads, and the assistant is switched on
- **THEN** the titles on record are read again without a search

#### Scenario: Questions looked up

- **WHEN** the user has the questions about a product looked up
- **THEN** their pages are opened without searching for the product again, and the answer says how many questions are left

#### Scenario: Tests for a model

- **WHEN** the user asks for tests of a model twice in a row
- **THEN** they are looked up once

#### Scenario: The product is gone

- **WHEN** a product is deleted while such a request waits
- **THEN** the request goes with it and nothing is spent

#### Scenario: The assistant rests

- **WHEN** a request to read is taken up and the month's limit has been reached
- **THEN** nothing is asked of the provider, and the request is answered
