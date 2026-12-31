## ADDED Requirements

### Requirement: Application and worker talk through the database

The system SHALL store requests, settings, the worker's report and the search allowance in the shared database, so neither process needs an address of the other.

A stored setting that can no longer be read MUST count as not set, and MUST NOT keep the worker from starting. The allowance record holds counts and dates only: the provider's answer also carries the key and the account's address, and neither may be stored.

#### Scenario: Unreadable setting

- **WHEN** a stored setting does not match what the code expects
- **THEN** the default applies

#### Scenario: Allowance stored

- **WHEN** the provider's answer about the allowance is stored
- **THEN** the record contains the searches left, the monthly allowance, the day of renewal and the time of the answer, and nothing else
