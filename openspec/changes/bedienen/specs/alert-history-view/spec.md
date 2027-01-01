## ADDED Requirements

### Requirement: An entry says what its message was about

The system SHALL name on every entry what the message reported: a reached target, a fall in price, a new lowest price, or something newly found.

A message about several offers MUST be shown with the lines it was sent with, because nothing else says which offers it named. One that named no price MUST NOT be shown with one.

Where the quiet hours held a message back, the entry MUST say for when it was set, and before that moment that it is still to come. This is what the notification server was asked to do and no statement about the phone.

#### Scenario: Reason named

- **WHEN** a fall in price was reported
- **THEN** the entry says so and not that a target was reached

#### Scenario: Several offers

- **WHEN** a message named four new offers and counted three more
- **THEN** the entry shows those lines

#### Scenario: Classified ads only

- **WHEN** a message was about new ads
- **THEN** the entry shows them and no price, and does not say that something about it is unknown

#### Scenario: Held back

- **WHEN** a message from 03:00 was set for 07:00 and it is 05:00
- **THEN** the entry says that it comes after the quiet hours, at 07:00

## MODIFIED Requirements

### Requirement: An entry explains why it fired

The system SHALL show the comparison that was in force when the alert was sent — the threshold, the value compared against it, and what both amounts covered.

An alert about a target fires because a price met it. Showing the price without the target leaves the record unable to answer the one question a history screen exists for. Showing the *current* specification instead would be worse: the threshold is editable, and so is the quantity that decides whether an amount means "per item" or "for the whole set". After one edit the screen would assert a reason that was never the reason, or state a correct amount under a label that misdescribes it by the size of the set.

An entry MUST derive every part of that comparison from the alert record. Where it was not recorded — including where only part of it was — the entry MUST say so rather than substituting anything from the product's present specification. A message with another reason may have been sent without a target; then there is none to be missing, and the entry says nothing about it.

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

- **WHEN** an alert about a target carries some but not all of the recorded comparison
- **THEN** the entry states that the target is unknown rather than completing it from the product

#### Scenario: The price carries its unit

- **WHEN** a triggering price is shown for a product of more than one item
- **THEN** the amount is shown together with what it covers, never as a bare number

#### Scenario: The merchant's listing carries the offer's own count

- **WHEN** the price a merchant listed is shown
- **THEN** it is labelled with how many items that offer covered, which may differ from what the user wants

#### Scenario: Sent without a target

- **WHEN** a new lowest price was reported for a product without a target
- **THEN** the entry shows the price and no target, and does not call it unknown
