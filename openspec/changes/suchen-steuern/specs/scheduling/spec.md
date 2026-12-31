## ADDED Requirements

### Requirement: One run at a time, and no request is lost

The system SHALL run one thing at a time and MUST NOT lose what a user asked for.

Two runs at once would spend the budget twice and could alert twice for the same price. A search on request therefore waits for a run in progress, and a scheduled run waits for a search on request. Only a scheduled tick that arrives while a scheduled run is still going is dropped, because the prices cannot have moved in between. The drop MUST be reported.

#### Scenario: Request during a run

- **WHEN** a search is requested while a run is in progress
- **THEN** it starts when that run has finished

#### Scenario: Tick during a requested search

- **WHEN** the scheduled time arrives while a requested search is running
- **THEN** the scheduled run starts afterwards

#### Scenario: Tick during a scheduled run

- **WHEN** the scheduled time arrives while the previous scheduled run is still in progress
- **THEN** no second run starts, and the skip is reported

#### Scenario: A failed run releases the lock

- **WHEN** a run ends with an error
- **THEN** the next one is able to start

### Requirement: A search can be requested from the application

The system SHALL let a user request a search for one product or for all active ones, and MUST answer every request.

The application stores the request, the worker carries it out: it alone holds the search credential, and it alone may spend searches. The answer MUST distinguish done, failed, expired and interrupted, and carry the reason where there is one.

A request MUST NOT be stored twice while the first is still open. One that is older than ten minutes when a worker starts MUST expire instead of being carried out.

#### Scenario: Search requested

- **WHEN** a user requests a search for a product
- **THEN** the worker searches that product and no other, and the request is answered with what was found

#### Scenario: Requested twice

- **WHEN** the same search is requested again before it has finished
- **THEN** only one is carried out

#### Scenario: Worker stopped while searching

- **WHEN** the worker ends during a requested search
- **THEN** the request is answered as interrupted, at the latest when a worker starts again

#### Scenario: Nobody was there

- **WHEN** a worker starts and finds a request older than ten minutes
- **THEN** it is answered as expired and no search is spent

### Requirement: The search times are a setting

The system SHALL take the search times from the stored setting, and from the environment only while none is stored. A change MUST take effect without a restart.

The setting holds one to four times of day. An expression in the environment keeps working as before.

#### Scenario: Times changed while the worker runs

- **WHEN** the user saves other times
- **THEN** the running worker uses them for its next search

#### Scenario: Nothing stored

- **WHEN** no times are stored
- **THEN** the expression from the environment applies, or the default without one

### Requirement: Each product has its own interval

The system SHALL let each product be searched at every scheduled time, daily, every two days, weekly or only on request, and MUST leave a product out of a scheduled run that is not due.

Days are counted by the calendar in the worker's time zone, not in hours: twenty-four hours after a search that took a minute is a minute late, and the product would skip a day sooner or later.

#### Scenario: Not due

- **WHEN** a weekly product was searched yesterday
- **THEN** the scheduled run spends no search on it

#### Scenario: Only on request

- **WHEN** a product is searched only on request
- **THEN** no scheduled run includes it, and a request does

### Requirement: The worker reports that it is alive

The system SHALL record at least once a minute that the worker is running, what it is doing and when it will search next, and MUST record an orderly end.

#### Scenario: Running

- **WHEN** the worker is waiting or searching
- **THEN** the record says which, and is never older than a minute

#### Scenario: Ended in order

- **WHEN** the worker is stopped by a signal
- **THEN** the record says that it stopped and when

## REMOVED Requirements

### Requirement: Runs never overlap

**Reason**: Dropping whatever overlaps was right while every run was a scheduled one. Somebody who presses a button waits for an answer.
**Migration**: Two runs still never happen at once. „One run at a time, and no request is lost“ says what waits and what is dropped.
