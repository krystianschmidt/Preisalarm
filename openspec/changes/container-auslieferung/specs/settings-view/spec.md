## ADDED Requirements

### Requirement: The schedule is shown with the time zone it is evaluated in

The system SHALL display the worker schedule together with the time zone in which it is interpreted.

A cron expression is a statement about a local hour, and the screen exists so an operator can check what the system is set to without a terminal. Once the worker's clock need not be the reader's clock — which is the ordinary case for a deployed stack — a bare expression is an incomplete answer that reads like a complete one, and the discrepancy shows up only as runs happening at an unexpected hour.

The screen MUST NOT convert the schedule into the reader's local time, because the reader's browser clock is not evidence about the worker's process. It states the configured value and the zone it is read in.

#### Scenario: Schedule is displayed with its time zone

- **WHEN** the settings screen shows the schedule
- **THEN** it shows the time zone that schedule is interpreted in

#### Scenario: No conversion into the reader's clock

- **WHEN** the reader's browser is in a different time zone than the configured one
- **THEN** the screen still reports the configured schedule and zone, and does not restate the hour in the reader's local time
