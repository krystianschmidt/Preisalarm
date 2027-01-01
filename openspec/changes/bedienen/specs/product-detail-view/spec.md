## ADDED Requirements

### Requirement: A bought product shows what it cost

The system SHALL show on the screen of a bought product that it was bought, when and where, and MUST show the paid price in place of the best one, with its distance to the target.

It offers no search, no change of what is reported and no editing, because nothing would come of them. What was found and measured stays visible.

#### Scenario: Price noted

- **WHEN** a product with a target of 480 € was bought for 455 €
- **THEN** the screen shows 455 € as paid, and how far below the target that is

#### Scenario: Nothing noted

- **WHEN** neither price nor shop was entered
- **THEN** the screen says that it was not stated, and shows no market price in its place

### Requirement: The price history can be taken along as a file

The system SHALL offer a product's measurements as a file a German spreadsheet program opens without questions.

It MUST hold every measurement, one line each, those that do not count included, with the reason: whoever does their own sums can only leave out what they see. For more than one item the price for the whole quantity stands beside the offer's own. Whether something is new or used is stated only where somebody said so.

Titles come from outside. One that a spreadsheet would run as a formula MUST arrive as text.

#### Scenario: Download

- **WHEN** the user takes the history along
- **THEN** a file named after the product is saved, with one line per measurement

#### Scenario: Withdrawn measurement

- **WHEN** a measurement was withdrawn
- **THEN** its line says that it does not count, and why

#### Scenario: Title that looks like a formula

- **WHEN** an offer's title begins with an equals sign
- **THEN** the spreadsheet shows the title and calculates nothing

#### Scenario: Unknown product

- **WHEN** the file of a product is requested that does not exist
- **THEN** the answer says so, and nothing is saved

## MODIFIED Requirements

### Requirement: Alert configuration display

The system SHALL show what is reported about the product: the threshold, the basis it applies to, whether messages are sent at all, on which occasions, and the quiet hours in force.

All of it but the quiet hours MUST be editable here; those hold for every product, and the screen leads to where they are set. Any control that is present MUST actually take effect — a control that appears editable and silently discards changes is a defect, and so is a value the user can see is wrong but cannot correct.

The form MUST show the currency the amount is in, which is the one the product is tracked in. For a product of a single item the two bases mean the same, so no choice between them is offered. After the target was removed or changed elsewhere, the form MUST show what is stored now and not the previous amount, which would otherwise stand ready to be saved again.

The screen MUST say beside each occasion how often it is reported: a reached target once, until the price has risen above it again, or every new offer that fits. Otherwise the silence after the first notification cannot be told from a fault. It MUST say from when on a low and a fall can be told, and it MUST say so where the choice made leads to no message at all. Where a product is searched only on request, it MUST say that nothing comes by itself.

#### Scenario: Alert configuration shown

- **WHEN** a product with a threshold is opened
- **THEN** the threshold, its basis and the occasions for a message are displayed

#### Scenario: Threshold edited from the detail screen

- **WHEN** the user changes the threshold amount and confirms
- **THEN** the new amount is stored and the screen shows it without a manual reload

#### Scenario: Basis switched from the detail screen

- **WHEN** the user switches the threshold basis between per item and per set
- **THEN** the new basis is stored
- **AND** the displayed price and its unit label reflect the new basis

#### Scenario: Target in the product's currency

- **WHEN** the target of a product tracked in CHF is edited
- **THEN** the form shows CHF beside the amount
- **AND** the stored target is still in CHF afterwards

#### Scenario: Removed target leaves an empty field

- **WHEN** the user removes the target
- **THEN** the amount field is empty

#### Scenario: The once-only rule is stated

- **WHEN** a product whose messages are switched on is opened
- **THEN** the screen says beside the reached target that it is announced once until the price has risen above it again

#### Scenario: Alerting switched off

- **WHEN** the user switches the messages off
- **THEN** the product continues to be tracked and the screen shows that nothing is sent
- **AND** it makes no statement about how often it notifies

#### Scenario: Invalid input does not reach storage

- **WHEN** the user submits an invalid threshold amount
- **THEN** an error naming the field is shown and the stored configuration is unchanged

#### Scenario: A choice that stays silent

- **WHEN** a product has no target, reports a reached target only and nothing else
- **THEN** the screen says that no message will come this way

#### Scenario: Searched on request only

- **WHEN** messages are switched on for a product that is searched only on request
- **THEN** the screen says that none comes by itself

### Requirement: Product actions on the detail screen

The system SHALL offer, on a product's detail screen, the actions that change the product itself: pausing or resuming tracking, closing it as bought, editing, copying, and deleting the product.

The available action MUST reflect current state — a paused product offers resuming, an active one offers pausing, a bought one offers watching it again and neither editing nor buying. Deletion MUST require confirmation and, once complete, MUST navigate away from the detail screen of a product that no longer exists and MUST be confirmed on the screen it leads to.

#### Scenario: Pause offered for an active product

- **WHEN** an active product's detail screen is open
- **THEN** a pause action is offered and a resume action is not

#### Scenario: Resume offered for a paused product

- **WHEN** a paused product's detail screen is open
- **THEN** a resume action is offered and a pause action is not

#### Scenario: Deletion navigates away

- **WHEN** the user deletes the product from its detail screen and confirms
- **THEN** the product is removed and the user is taken to the product list
- **AND** a notice there names the product that was deleted

#### Scenario: Status change is reflected immediately

- **WHEN** the user pauses the product
- **THEN** the status badge and the paused banner update without a manual reload

#### Scenario: Bought product

- **WHEN** a bought product's detail screen is open
- **THEN** it offers watching it again, copying and deleting
