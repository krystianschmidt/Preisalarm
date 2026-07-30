## ADDED Requirements

### Requirement: Every alert that was sent is visible

The system SHALL present the record of alerts it has sent, newest first, with the product, the price that triggered the alert, and when it was sent.

The record exists today and is read only by the deduplication rule. That makes the rule's effect — not being told the same thing twice — impossible to check from the outside: a user who thinks an alert was missed, or arrived twice, has nowhere to look.

An entry MUST link to the product it belongs to, and to the offer if the triggering price point carries a URL.

#### Scenario: Sent alerts listed

- **WHEN** alerts have been sent
- **THEN** each is shown with its product, its triggering price and the time it was sent

#### Scenario: Newest first

- **WHEN** several alerts exist
- **THEN** they are ordered with the most recent first

#### Scenario: Grouped by age

- **WHEN** alerts from different days are shown
- **THEN** they are grouped so that "was there anything today" is answerable at a glance

#### Scenario: Nothing sent yet

- **WHEN** no alert has ever been sent
- **THEN** the screen says so as a state, rather than showing an empty list

### Requirement: An entry explains why it fired

The system SHALL show the price threshold that was in force when the alert was sent, alongside the price that triggered it.

An alert fires because a price met a target. Showing the price without the target leaves the record unable to answer the one question a history screen exists for. Showing the *current* target instead would be worse: the threshold is editable, so after one edit the screen would assert a reason that was never the reason.

Where the triggering threshold was not recorded, the entry MUST say that rather than substituting the product's present target.

#### Scenario: Threshold shown with the price

- **WHEN** an alert recorded the threshold it decided against
- **THEN** the entry shows that threshold and the difference to the triggering price

#### Scenario: An edited target does not rewrite history

- **WHEN** a product's threshold is changed after an alert was sent
- **THEN** the entry still shows the threshold that was in force when it fired

#### Scenario: A record without a threshold admits it

- **WHEN** an alert predates the recording of its threshold
- **THEN** the entry shows the price alone and states that the target of the time is unknown

#### Scenario: The price carries its unit

- **WHEN** a triggering price is shown for a product of more than one item
- **THEN** the amount is shown together with what it covers, never as a bare number

### Requirement: Delivery is described as what was actually established

The system SHALL describe an alert's delivery as the transport accepting the message, and MUST NOT present it as confirmation that the user received anything.

The record is written only after delivery succeeds, which is what keeps a failed send from silencing a product. That establishes that the notification service accepted the request — not that a device was reached, and not that anybody read it. No real notification has ever been verified from this project.

#### Scenario: Channel shown without a delivery claim

- **WHEN** an alert entry is shown
- **THEN** it names the channel that accepted the message and claims nothing about receipt

### Requirement: Nothing is claimed that would need a fresh request

The system SHALL NOT present the current availability, price, or validity of an offer that an alert referred to.

An alert's price point is a measurement from the moment it was taken. Whether the offer still stands can only be answered by fetching it again, which would spend metered search quota from a screen the user opened to read — and asserting it without fetching would be inventing state.

#### Scenario: No availability claim

- **WHEN** an alert refers to an offer
- **THEN** the entry presents the recorded measurement and makes no claim about the offer's present state

#### Scenario: Reading the screen costs nothing

- **WHEN** the alert history is opened
- **THEN** no search or provider request is made
