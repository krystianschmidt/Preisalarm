## ADDED Requirements

### Requirement: The assistant is switched on here, with its limit and its cost

The system SHALL offer to switch the assistant on and off, to choose how careful it is, and to set what it may cost in a month.

The screen MUST say what it does, whether it is at work and if not why, and what this month has cost so far and for what. That figure is worked out from a price list and MUST say so. A model whose price is not known is named instead of being counted as free.

The model credential is the only optional one. Its absence MUST NOT be presented as a fault, and the screen says what works without it.

#### Scenario: Off by default

- **WHEN** nobody has touched the setting
- **THEN** the assistant is off, and the screen says that the rules decide alone

#### Scenario: The key is missing

- **WHEN** the assistant is switched on and no key is configured
- **THEN** the screen says that the key is missing

#### Scenario: Limit reached

- **WHEN** this month's use has reached the limit
- **THEN** the screen says so and when it goes on

#### Scenario: Where the money went

- **WHEN** the conversation and the reading of offers have both been used this month
- **THEN** the screen shows the sum and each part

### Requirement: Opening pages can be switched off

The system SHALL let the user decide whether runs open pages to look something up, and MUST say what that costs and which searches go first. It is on until somebody switches it off.

Having the questions about one product looked up stays possible either way: that is asked for, and its cost stands beside it.

#### Scenario: Switched off

- **WHEN** it is switched off
- **THEN** no run opens a page to look something up, and what a title leaves open is asked

#### Scenario: Never touched

- **WHEN** nobody has changed it
- **THEN** pages are opened, and the screen says so

## MODIFIED Requirements

### Requirement: Configuration status is visible without a terminal

The system SHALL show, in the interface, whether each credential the system needs is configured.

Three of the system's capabilities depend on a credential: searching, notifying, and what a language model does. Each absence is already reported clearly — in the worker's startup output, which a user of the web application never sees. On screen the symptom is a product list that never changes, which looks exactly like a market in which no price moved.

The status MUST say what is missing and what stops working as a result, so the reader does not have to know which capability depends on which value. The model key is optional and MUST be shown as such.

#### Scenario: Missing search credential is visible

- **WHEN** no search credential is configured
- **THEN** the screen says so and states that runs will find nothing

#### Scenario: Missing notification topic is visible

- **WHEN** no notification topic is configured
- **THEN** the screen says so and states that reached targets will not be announced

#### Scenario: Missing model credential is visible

- **WHEN** no model credential is configured
- **THEN** the screen shows it as optional and states that products are created with the form and the rules decide alone

#### Scenario: Configured credentials are shown as configured

- **WHEN** a credential is configured
- **THEN** the screen reports it as configured
