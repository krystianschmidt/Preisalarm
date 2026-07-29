# product-definition

## Purpose

Turning a description in the user's own words into a validated product specification, through conversation. Covers the two-tool exchange, what happens to everything the model produces before it is stored, the constraint that attribute keys must be checkable, the search-query bound, secret handling, and what the screen may offer at each stage.

This is the capability the tool is named for. Without it a product can only be created by editing seed code, and the difference between this and a URL tracker exists only in the data model.

The load-bearing part is **not** the chat. It is what stands between the model's output and the database: the model satisfies a JSON Schema, the worker reads through a Zod validator, and anything that passes the first and fails the second becomes a product listed on every screen and processed by nothing. The guard runs the worker's own validator, and rejects rather than repairs.

## Requirements

### Requirement: A vague description becomes a specification through conversation

The system SHALL let a user describe a product in their own words and produce a complete product specification from that description, asking for what is missing rather than guessing.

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

### Requirement: A turn is a question or a specification, never prose

The system SHALL require the model to answer through one of exactly two tools — one that asks a single clarifying question, one that delivers a complete specification — and MUST treat any other kind of answer as a provider failure.

This is what the two-tool design exists for. If the model may reply in prose, the difference between "still asking" and "done" becomes a guess about text, and the guess is made in code that then either stores an unfinished specification or discards a finished one.

A conversation that does not converge MUST be reported as a failure rather than resolved by storing what has been collected so far. An unfinished specification is not one the user agreed to.

#### Scenario: The model must call a tool

- **WHEN** a turn is sent to the provider
- **THEN** the request requires one of the two tools to be used

#### Scenario: Prose is a failure, not an answer

- **WHEN** the provider returns a turn with no tool call
- **THEN** it is reported as a failure and nothing is stored

#### Scenario: An unknown tool is a failure

- **WHEN** the provider returns a tool the system does not define
- **THEN** it is reported as a failure

#### Scenario: A conversation that will not converge stops

- **WHEN** the exchange exceeds its turn limit
- **THEN** it is reported as not having converged, and no specification is saved

### Requirement: Nothing is stored that the rest of the system cannot read

The system SHALL validate a produced specification with the same validator the worker uses before offering it to the user, and MUST NOT store one that fails.

The model satisfies a JSON Schema; the worker reads through a Zod validator. Two validators over one shape means anything passing the first and failing the second becomes a product that is listed on every screen and processed by nothing — the worst available outcome, because it looks fine.

A failure MUST be reported and MUST NOT be repaired silently. Filling in a default for a field the model got wrong produces a product the user never agreed to.

Validation MUST be repeated where the specification re-enters the server, not only where it was produced. A value that made a round trip through the browser is untrusted regardless of how it was created.

#### Scenario: Invalid specification is not stored

- **WHEN** the model produces a specification the validator rejects
- **THEN** nothing is written

#### Scenario: Failure is visible

- **WHEN** a specification fails validation
- **THEN** the user is told, and the offending part is named

#### Scenario: Nothing is repaired

- **WHEN** a specification is rejected
- **THEN** no corrected or defaulted version of it is offered in its place

#### Scenario: Stored specification reads back

- **WHEN** a product is created from the conversation
- **THEN** reading its stored specification back succeeds

#### Scenario: Re-validated on submission

- **WHEN** a specification is submitted for creation
- **THEN** it is validated again before anything is written

### Requirement: Attribute keys are limited to those the matcher can check

The system SHALL restrict a specification's required attributes to keys for which a matcher exists, and MUST reject a specification carrying an unknown key rather than storing it.

This is the sharpest failure this capability can cause. An attribute key with no matcher escalates **every** offer for that product to `uncertain` — by design, because the alternative is deciding silently. A model free to invent `farbe` or `tragfähigkeit` therefore creates a product whose every offer becomes a review question, and no answer to any of them helps, because the specification is what cannot be checked.

The rejection MUST name the key. A product that quietly cannot match is indistinguishable from one for which nothing is on sale.

The set of checkable keys MUST be derived from the matcher table rather than restated. A matcher added later has to reach both the model and the check without a second edit, or the model keeps avoiding a key that would now work.

#### Scenario: Known keys accepted

- **WHEN** a specification uses only attribute keys that have matchers
- **THEN** it is accepted

#### Scenario: Unknown key rejected

- **WHEN** a specification requires an attribute no matcher can check
- **THEN** it is rejected and the key is named

#### Scenario: The model is told which keys exist

- **WHEN** the conversation is started
- **THEN** the set of checkable attribute keys is part of what the model is given

#### Scenario: The rule survives a new matcher

- **WHEN** a matcher is added to the table
- **THEN** both the instruction to the model and the check accept its key without a further edit

#### Scenario: Optional attributes are not restricted

- **WHEN** a specification carries an optional attribute with no matcher
- **THEN** it is accepted, because optional attributes do not gate a match

### Requirement: A conversation cannot commit the search budget

The system SHALL bound the number of search queries a specification may carry.

Every query is a metered search, spent on every run of every product. The monthly allowance is around one hundred. A model that helpfully produces eight queries for one product silently multiplies the cost of that product forever, and nothing in the pipeline would report it as anything other than the budget running out early.

Exceeding the bound MUST be a rejection, not a truncation. Silently keeping the first few discards part of what the model produced and leaves a specification the user never saw agreed to.

At least one query is required — a specification with none is never searched and would sit in the list looking active.

#### Scenario: Query count is capped

- **WHEN** a produced specification carries more queries than the limit
- **THEN** it is rejected rather than stored

#### Scenario: Excess queries are not silently dropped

- **WHEN** a specification exceeds the query limit
- **THEN** no shortened version of it is offered in its place

#### Scenario: At least one query required

- **WHEN** a produced specification carries no search query
- **THEN** it is rejected

### Requirement: The user sees what they are agreeing to before they agree

The system SHALL show the specification alongside the conversation, and MUST NOT offer to create the product until a complete and valid specification exists.

The user is accepting a set of matching rules that will run unattended for months. Presenting only a chat and a button asks them to approve something they never saw.

Fields not yet settled MUST be distinguishable from fields already filled, so "not asked yet" does not read as "empty".

**There is no partially-filled state**, and the screen MUST NOT imply one. A turn is either a question or a complete specification, so the panel goes from "all open" to "all settled" in one step. Rendering a progress that the conversation does not have would be inventing system state.

#### Scenario: Nothing settled yet

- **WHEN** no specification has been produced
- **THEN** the panel lists the fields that will be filled and marks them as still open

#### Scenario: Settled fields are shown

- **WHEN** a specification has been produced
- **THEN** its values are shown, including the price target with the unit it applies to

#### Scenario: Creation offered only when valid

- **WHEN** no complete, validated specification exists
- **THEN** creating the product is not offered at all, rather than offered and inert

#### Scenario: Creation offered when complete

- **WHEN** a complete specification has passed validation
- **THEN** creating the product is offered

### Requirement: The provider key is a secret and the provider is not trusted to be up

The system SHALL keep the API key out of every log line, error message and rendered page, and SHALL report a provider failure as a failure rather than as an empty answer.

Same treatment as the search key and the notification topic. A key in an error message is a key in a screenshot.

The provider client MUST NOT be reachable from code that runs in the browser. A key in a client bundle is a published key, and no amount of redaction elsewhere recovers from that.

A provider that is unreachable, rate-limited, or that declines the request MUST surface as an error the user can act on. A declined request in particular can arrive as a *successful* response carrying no content — reading the content first would report it as "the model called no tool" and hide the cause, so the decline MUST be recognised before the content is examined.

#### Scenario: Key never appears in output

- **WHEN** any error involving the provider is reported
- **THEN** no key value appears in it

#### Scenario: Key and client stay on the server

- **WHEN** the application is built
- **THEN** neither the provider client nor the key is present in anything served to the browser

#### Scenario: Missing key is stated plainly

- **WHEN** the conversation is started without a configured key
- **THEN** the screen says the definition chat is unavailable and why, rather than offering an input that cannot be answered

#### Scenario: Provider failure is reported

- **WHEN** the provider returns an error or an unusable response
- **THEN** the user is told the attempt failed, and the conversation so far is not discarded

#### Scenario: A declined request is recognised as such

- **WHEN** the provider declines a request and returns no content
- **THEN** it is reported as a decline rather than as a missing tool call

### Requirement: The suite never calls the provider

The system SHALL take its model client as an injected dependency, so tests exercise the conversation without a network call.

Identical to the search client and the notifier, and for the same two reasons: a live call from a watch loop costs real money, and a test that depends on a model's wording tests the model rather than the code.

#### Scenario: Conversation driven by a stub

- **WHEN** the conversation logic is tested
- **THEN** it runs against an injected client and issues no request

#### Scenario: Tool responses are the unit under test

- **WHEN** a stub returns a clarifying-question tool call
- **THEN** the conversation surfaces that question without contacting a provider
