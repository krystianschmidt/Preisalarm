## ADDED Requirements

### Requirement: How it operates can be changed, a credential cannot

The system SHALL offer to change how it operates, and MUST NOT offer to change a credential.

What the user decides day to day — when to search — is a setting and lives in the database. A credential stays in the environment: accepting one would mean taking it over a request and writing it to disk from a request handler, on an application nobody signs in to. The screen MUST name where a credential is maintained.

#### Scenario: Search times can be changed

- **WHEN** the user picks other times and saves
- **THEN** the worker searches at those times without being restarted

#### Scenario: No credential can be entered

- **WHEN** the settings screen renders
- **THEN** no field accepts a credential, and the screen names where each is maintained

### Requirement: The remaining allowance is shown as the provider states it

The system SHALL show how many searches are left, as the provider itself states it, together with when it said so and when the allowance is renewed.

A count of our own runs misses everything spent outside them and MUST NOT be turned into a remainder. Where the provider has not answered yet, the screen says that nothing is known.

Before saving a schedule the screen MUST show what it will consume in a month, and MUST say so when that is more than the allowance.

#### Scenario: Remaining searches are shown with their moment

- **WHEN** the provider has answered
- **THEN** the screen shows searches left, the monthly allowance, the time of the answer and the day of renewal

#### Scenario: Nothing known yet

- **WHEN** no answer has been stored
- **THEN** the screen says so and shows no number

#### Scenario: A schedule that does not fit

- **WHEN** the chosen times would spend more than the monthly allowance
- **THEN** the screen says so before anything is saved

### Requirement: Opening the settings costs nothing

The system SHALL NOT make any request in order to render the settings.

A test message is the one check it offers: whether it arrives can only be seen on the phone, and it costs nothing. A test search MUST NOT be offered, because a search for a product answers the same question with a result worth keeping.

#### Scenario: Opening the screen spends nothing

- **WHEN** the settings screen is opened
- **THEN** no search or provider request is made

#### Scenario: Test message

- **WHEN** the user asks for a test message
- **THEN** the worker sends one the way it sends an alert, and the screen reports whether the service accepted it

#### Scenario: Test message fails

- **WHEN** the service refuses the message
- **THEN** the screen says why, without naming the topic

### Requirement: The search times in force are shown, wherever they come from

The system SHALL display the search times together with the time zone in which they are interpreted, and MUST say when they come from the environment instead of a saved setting.

The screen MUST NOT convert them into the reader's local time: the browser's clock is no evidence about the worker's process.

#### Scenario: Schedule is displayed with its time zone

- **WHEN** the settings screen shows the schedule
- **THEN** it shows the time zone that schedule is interpreted in

#### Scenario: An expression from the environment is in force

- **WHEN** nothing has been saved and the environment holds an expression that is no list of times
- **THEN** the screen shows that expression and says that saving replaces it

## REMOVED Requirements

### Requirement: The screen reads and does not write

**Reason**: How often is searched is a decision of every day. In a file on the server it was out of reach for the person who makes it.
**Migration**: Credentials stay where they were. The search times move into the database once they are saved for the first time.

### Requirement: Search consumption is reported as a floor

**Reason**: The provider states what is left, free of charge. Our own count missed everything spent outside our runs.
**Migration**: None. The runs keep their own counts.

### Requirement: The screen costs nothing to open

**Reason**: It also ruled out every check. A test message is one that costs nothing and that only the phone can answer.
**Migration**: None.
