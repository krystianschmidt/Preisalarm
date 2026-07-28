## ADDED Requirements

### Requirement: A vague description becomes a specification through conversation

The system SHALL let a user describe a product in their own words and produce a complete product specification from that description, asking for what is missing rather than guessing.

This is the capability the tool is named for. Without it a product can only be created by editing seed code, and the difference between this tool and a URL tracker exists only in the data model.

The model MUST ask **one** question at a time. A model that returns four questions at once has stopped being a conversation and become a form with extra steps, and the answers arrive as one blob that cannot be attributed back.

#### Scenario: Complete description needs no questions

- **WHEN** a description already contains everything the specification requires
- **THEN** a specification is produced without a clarifying question

#### Scenario: Missing information is asked about

- **WHEN** a description leaves a required part of the specification open
- **THEN** the system asks about it rather than choosing a value

#### Scenario: One question at a time

- **WHEN** several things are unclear at once
- **THEN** one question is put to the user, not several

#### Scenario: Answer continues the same conversation

- **WHEN** the user answers a clarifying question
- **THEN** the exchange continues with the earlier turns intact, not from the beginning

### Requirement: Nothing is stored that the rest of the system cannot read

The system SHALL validate a produced specification with the same validator the worker uses before offering it to the user, and MUST NOT store one that fails.

The model satisfies a JSON Schema; the worker reads through `parseSpec`. Two validators over one shape means anything passing the first and failing the second becomes a product that is listed on every screen and processed by nothing — the worst available outcome, because it looks fine.

A failure MUST be reported and MUST NOT be repaired silently. Filling in a default for a field the model got wrong produces a product the user never agreed to.

#### Scenario: Invalid specification is not stored

- **WHEN** the model produces a specification the validator rejects
- **THEN** nothing is written

#### Scenario: Failure is visible

- **WHEN** a specification fails validation
- **THEN** the user is told, and the offending part is named

#### Scenario: Stored specification reads back

- **WHEN** a product is created from the conversation
- **THEN** reading its stored specification back succeeds

### Requirement: Attribute keys are limited to those the matcher can check

The system SHALL restrict a specification's required attributes to keys for which a matcher exists, and MUST reject a specification carrying an unknown key rather than storing it.

This is the sharpest failure this change can cause. An attribute key with no matcher escalates **every** offer for that product to `uncertain` — by design, because the alternative is deciding silently. A model free to invent `farbe` or `tragfähigkeit` therefore creates a product whose every offer becomes a review question, and no answer to any of them helps, because the specification is what cannot be checked.

The rejection MUST name the key. A product that quietly cannot match is indistinguishable from one for which nothing is on sale.

#### Scenario: Known keys accepted

- **WHEN** a specification uses only attribute keys that have matchers
- **THEN** it is accepted

#### Scenario: Unknown key rejected

- **WHEN** a specification requires an attribute no matcher can check
- **THEN** it is rejected and the key is named

#### Scenario: The model is told which keys exist

- **WHEN** the conversation is started
- **THEN** the set of checkable attribute keys is part of what the model is given

#### Scenario: Optional attributes are not restricted

- **WHEN** a specification carries an optional attribute with no matcher
- **THEN** it is accepted, because optional attributes do not gate a match

### Requirement: A conversation cannot commit the search budget

The system SHALL bound the number of search queries a specification may carry.

Every query is a metered search, spent on every run of every product. The monthly allowance is around one hundred. A model that helpfully produces eight queries for one product silently multiplies the cost of that product forever, and nothing in the pipeline would report it as anything other than the budget running out early.

At least one query is required — a specification with none is never searched and would sit in the list looking active.

#### Scenario: Query count is capped

- **WHEN** a produced specification carries more queries than the limit
- **THEN** it is rejected rather than stored

#### Scenario: At least one query required

- **WHEN** a produced specification carries no search query
- **THEN** it is rejected

### Requirement: The user sees the specification take shape before committing

The system SHALL show the specification as it fills in during the conversation, and MUST NOT offer to create the product until a complete and valid specification exists.

The user is accepting a set of matching rules that will run unattended for months. Presenting only a chat and a button asks them to approve something they never saw.

Values still missing MUST be distinguishable from values already settled, so "not asked yet" does not read as "empty".

#### Scenario: Specification visible while incomplete

- **WHEN** part of the specification is settled and part is not
- **THEN** the settled part is shown, and the missing part is marked as still open

#### Scenario: Creation offered only when valid

- **WHEN** the specification is incomplete or invalid
- **THEN** creating the product is not offered

#### Scenario: Creation offered when complete

- **WHEN** a complete specification has passed validation
- **THEN** creating the product is offered

### Requirement: The provider key is a secret and the provider is not trusted to be up

The system SHALL keep the API key out of every log line, error message and rendered page, and SHALL report a provider failure as a failure rather than as an empty answer.

Same treatment as the search key and the ntfy topic. A key in an error message is a key in a screenshot.

A model that is unreachable, rate-limited or returns something unusable MUST surface as an error the user can act on. Silently ending the conversation would look like the model had nothing to ask.

#### Scenario: Key never appears in output

- **WHEN** any error involving the provider is reported
- **THEN** no key value appears in it

#### Scenario: Missing key is stated plainly

- **WHEN** the conversation is started without a configured key
- **THEN** the screen says the definition chat is unavailable and why

#### Scenario: Provider failure is reported

- **WHEN** the provider returns an error or an unusable response
- **THEN** the user is told the attempt failed, and the conversation so far is not discarded

### Requirement: The suite never calls the provider

The system SHALL take its model client as an injected dependency, so tests exercise the conversation without a network call.

Identical to the search client and the notifier, and for the same two reasons: a live call from a watch loop costs real money, and a test that depends on a model's wording tests the model rather than the code.

#### Scenario: Conversation driven by a stub

- **WHEN** the conversation logic is tested
- **THEN** it runs against an injected client and issues no request

#### Scenario: Tool responses are the unit under test

- **WHEN** a stub returns a clarifying-question tool call
- **THEN** the conversation surfaces that question without contacting a provider
