## ADDED Requirements

### Requirement: A proposal can be adjusted by hand

The system SHALL let the user open a proposal of the conversation in the form, change it there and create the product from it, and MUST let them return to the conversation without losing it.

Changing one number should not take another message that costs money and may come back with something else changed as well.

#### Scenario: One detail is wrong

- **WHEN** the user opens the proposal in the form and changes the target
- **THEN** the product is created with that target and everything else as proposed

#### Scenario: Back to the conversation

- **WHEN** the user returns from the form without creating
- **THEN** the conversation and its proposal are as they were

### Requirement: A kind of product is asked for by its name

The chat SHALL be told to require the product itself and not merely a part or a property of it, because the search also finds that part alone and a part is the cheaper offer.

#### Scenario: A bicycle with a certain motor

- **WHEN** the user wants an e-bike with one of several motors
- **THEN** the instructions ask for a required entry with the names of the bicycle beside the list of motors

## MODIFIED Requirements

### Requirement: The provider key is a secret and the provider is not trusted to be up

The system SHALL keep the API key out of every log line, error message and rendered page, and SHALL report a provider failure as a failure rather than as an empty answer.

Same treatment as the search key and the notification topic. A key in an error message is a key in a screenshot.

The provider client MUST NOT be reachable from code that runs in the browser. A key in a client bundle is a published key, and no amount of redaction elsewhere recovers from that.

The key is optional. Without it the conversation MUST NOT be offered, and the form takes its place: what remains is a complete application that costs nothing.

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

- **WHEN** a new product is started without a configured key
- **THEN** the form is shown, and no input is offered that nobody can answer
- **AND** the settings name the key as optional and say what it would add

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
