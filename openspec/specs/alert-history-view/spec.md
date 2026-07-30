# alert-history-view

## Purpose

The record of what was announced. This is the only screen whose content is
entirely past, and every rule below follows from that: an entry describes an
event that already happened, so it must be built from what was written down at
the time rather than from a specification that has gone on being edited since.

Two temptations are what this capability exists to refuse. The first is reading
the product's present target to explain an old alert — free, plausible, and
wrong the first time anyone adjusts a threshold. The second is claiming more
about delivery or availability than was ever established.

## Requirements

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

The system SHALL show the comparison that was in force when the alert was sent — the threshold, the value compared against it, and what both amounts covered.

An alert fires because a price met a target. Showing the price without the target leaves the record unable to answer the one question a history screen exists for. Showing the *current* specification instead would be worse: the threshold is editable, and so is the quantity that decides whether an amount means "per item" or "for the whole set". After one edit the screen would assert a reason that was never the reason, or state a correct amount under a label that misdescribes it by the size of the set.

An entry MUST derive every part of that comparison from the alert record. Where it was not recorded — including where only part of it was — the entry MUST say so rather than substituting anything from the product's present specification.

#### Scenario: Threshold shown with the price

- **WHEN** an alert recorded the threshold it decided against
- **THEN** the entry shows that threshold and the difference to the triggering price

#### Scenario: An edited target does not rewrite history

- **WHEN** a product's threshold is changed after an alert was sent
- **THEN** the entry still shows the threshold that was in force when it fired

#### Scenario: A changed set size does not rewrite history

- **WHEN** a product's quantity is changed after an alert was sent
- **THEN** the entry still labels the amounts with the quantity that was in force when it fired

#### Scenario: A record without a comparison admits it

- **WHEN** an alert predates the recording of its comparison
- **THEN** the entry shows what the merchant listed and states that the target of the time is unknown

#### Scenario: A partial record is treated as unknown

- **WHEN** an alert carries some but not all of the recorded comparison
- **THEN** the entry states that the target is unknown rather than completing it from the product

#### Scenario: The price carries its unit

- **WHEN** a triggering price is shown for a product of more than one item
- **THEN** the amount is shown together with what it covers, never as a bare number

#### Scenario: The merchant's listing carries the offer's own count

- **WHEN** the price a merchant listed is shown
- **THEN** it is labelled with how many items that offer covered, which may differ from what the user wants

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
