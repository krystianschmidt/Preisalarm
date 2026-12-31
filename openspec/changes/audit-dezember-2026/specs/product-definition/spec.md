## REMOVED Requirements

### Requirement: A turn is a question or a specification, never prose

**Reason**: It rested on forcing the model to call a tool. Current models refuse such a request, so a plain-text answer is something said to the user and not a broken protocol.
**Migration**: "Only a delivered specification ends the conversation" takes its place. Nothing stored is affected.

## ADDED Requirements

### Requirement: Only a delivered specification ends the conversation

The system SHALL give the model exactly two tools — one that asks a single clarifying question, one that delivers a complete specification — and SHALL treat a conversation as finished only when the second is called.

This is what the two-tool design exists for: whether the model is still asking or done is never a guess about text. The model is told to answer through a tool every time, but it cannot be forced to, because current models refuse a request that tries. An answer in plain text is therefore something said to the user. It MUST be shown to them, and it ends nothing.

The provider refuses a conversation in which a tool call stays unanswered. Every call MUST be answered in the message that follows it: a question with what the user typed, a specification with what became of it. The history MUST only ever be appended to, because the model's reasoning in it stops being valid when anything before it changes.

An answer that was cut off MUST be reported as a failure. It can hold a tool call that still parses and lacks its last fields, which would be offered as if it were complete.

A conversation that does not converge MUST be reported as a failure rather than resolved by storing what has been collected so far. An unfinished specification is not one the user agreed to.

#### Scenario: The model is offered both tools

- **WHEN** a turn is sent to the provider
- **THEN** the request carries the two tools and leaves the choice between them to the model
- **AND** it allows at most one call, because there is one user to answer it

#### Scenario: Plain text is shown and ends nothing

- **WHEN** the provider returns a turn with text and no tool call
- **THEN** the text is shown to the user, who can answer it
- **AND** no specification is offered

#### Scenario: The second message reaches the provider

- **WHEN** the user answers a question the model asked through its tool
- **THEN** the next request carries that answer as the result of that tool call

#### Scenario: A refused specification is explained to the model

- **WHEN** the model delivered a specification that was refused, and the user writes on
- **THEN** the next request tells the model that it was refused, which fields caused it and why

#### Scenario: A cut-off answer is a failure

- **WHEN** the provider's answer ends because its length limit was reached
- **THEN** it is reported as incomplete, even if it contains a readable tool call

#### Scenario: An empty answer is a failure

- **WHEN** the provider returns neither a tool call nor any text
- **THEN** it is reported as a failure and nothing is stored

#### Scenario: An unknown tool is a failure

- **WHEN** the provider returns a tool the system does not define
- **THEN** it is reported as a failure

#### Scenario: A conversation that will not converge stops

- **WHEN** the exchange exceeds its turn limit
- **THEN** it is reported as not having converged, and no specification is saved

## MODIFIED Requirements

### Requirement: Attribute keys are limited to those the matcher can check

The system SHALL restrict a specification's required attributes to keys for which a matcher exists and to values that matcher can read, and MUST reject a specification carrying anything else rather than storing it.

This is the sharpest failure this capability can cause. An attribute key with no matcher escalates **every** offer for that product to `uncertain` — by design, because the alternative is deciding silently. A model free to invent `farbe` or `tragfähigkeit` therefore creates a product whose every offer becomes a review question, and no answer to any of them helps, because the specification is what cannot be checked. A value the matcher cannot read fails the other way: `season: „Winterreifen“` looks like a requirement and rules out nothing.

The rejection MUST name the key. A product that quietly cannot match is indistinguishable from one for which nothing is on sale.

The set of checkable keys and values MUST be derived from the matcher table rather than restated. A matcher added later has to reach both the model and the check without a second edit, or the model keeps avoiding a key that would now work.

The model MUST be told where everything else belongs: a decisive property as the word merchants write into the title, a mere wish as an optional attribute.

#### Scenario: Known keys accepted

- **WHEN** a specification uses only attribute keys that have matchers, with values those matchers can read
- **THEN** it is accepted

#### Scenario: Unknown key rejected

- **WHEN** a specification requires an attribute no matcher can check
- **THEN** it is rejected and the key is named

#### Scenario: Unreadable value rejected

- **WHEN** a specification requires the season `Winterreifen`
- **THEN** it is rejected and the message names the values that are possible

#### Scenario: The model is told which keys exist

- **WHEN** the conversation is started
- **THEN** the checkable attribute keys and the values each understands are part of what the model is given

#### Scenario: The rule survives a new matcher

- **WHEN** a matcher is added to the table
- **THEN** both the instruction to the model and the check accept its key without a further edit

#### Scenario: Optional attributes are not restricted

- **WHEN** a specification carries an optional attribute with no matcher
- **THEN** it is accepted, because optional attributes do not gate a match

### Requirement: A conversation cannot commit the search budget

The system SHALL bound the number of search queries a specification may carry.

Every query is a metered search, spent on every run of every product. The provider's free plan allows 250 a month, and one product with five daily queries already uses 150 of them. A model that helpfully produces eight queries for one product silently multiplies the cost of that product forever, and nothing in the pipeline would report it as anything other than the budget running out early.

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

The user is accepting a set of matching rules that will run unattended for months. Presenting only a chat and a button asks them to approve something they never saw. Everything the filter will enforce MUST therefore be shown, required title tokens included, and what is not enforced MUST be marked as such.

Fields not yet settled MUST be distinguishable from fields already filled, so "not asked yet" does not read as "empty".

A proposal MUST become void as soon as the user writes something else. Left standing beside the next question, it could be created although it was just talked over.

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

#### Scenario: A later message voids the proposal

- **WHEN** a specification is on offer, the user writes „lieber nur Michelin“ and the model answers with a question
- **THEN** the panel shows its fields as open again and creating is no longer offered

#### Scenario: One click, one product

- **WHEN** creating was chosen and the new product's screen is still loading
- **THEN** creating cannot be chosen a second time

### Requirement: The provider key is a secret and the provider is not trusted to be up

The system SHALL keep the API key out of every log line, error message and rendered page, and SHALL report a provider failure as a failure rather than as an empty answer.

Same treatment as the search key and the notification topic. A key in an error message is a key in a screenshot.

The provider client MUST NOT be reachable from code that runs in the browser. A key in a client bundle is a published key, and no amount of redaction elsewhere recovers from that.

A provider that is unreachable, rate-limited, or that declines the request MUST surface as an error the user can act on. A declined request in particular can arrive as a *successful* response carrying no content — reading the content first would report it as "the model called no tool" and hide the cause, so the decline MUST be recognised before the content is examined.

A failed turn MUST leave the conversation as it was before, and what the user typed MUST be put back where it can be sent again.

The conversation passes through the browser, so what comes back from there MUST be checked before it is sent on. It MUST NOT be able to carry instructions of the operator's rank, or content the provider would fetch from elsewhere.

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
- **AND** the message that failed is in the input again

#### Scenario: A declined request is recognised as such

- **WHEN** the provider declines a request and returns no content
- **THEN** it is reported as a decline rather than as a missing tool call

#### Scenario: A forged conversation is refused

- **WHEN** a conversation is submitted that contains a message of another role than user and assistant, or a document to be fetched from an address
- **THEN** it is refused before any request is made
