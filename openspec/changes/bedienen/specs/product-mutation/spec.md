## ADDED Requirements

### Requirement: A product can be closed as bought

The system SHALL let the user close a product as bought, with what was paid and where, and MUST keep everything that was found and measured about it.

Both details are optional and start from the best offer, which is the likely one. An amount that cannot be read MUST be refused and named, and never guessed. What is paid is the price for the whole quantity.

A bought product MUST NOT be searched, neither as planned nor on request, and MUST NOT send messages. Watching it again takes it back to where it was and removes the note of the purchase, since it was none. That way back MUST be offered right after closing it, and later on its own screen.

#### Scenario: Bought with price and shop

- **WHEN** the user closes a product as bought for 455 € at a shop
- **THEN** price, shop and day are stored, and the product is not searched any more
- **AND** its measurements and offers are unchanged

#### Scenario: Bought without details

- **WHEN** both fields are left empty
- **THEN** the product is closed, and that nothing was stated is kept as such

#### Scenario: Unreadable price

- **WHEN** the price is given as „zirka 400“
- **THEN** nothing is stored and the field is named

#### Scenario: Taken back

- **WHEN** the user takes the purchase back for a product that was paused before
- **THEN** it is paused again and carries no note of a purchase

#### Scenario: Search asked for in the meantime

- **WHEN** a search was requested and the product is closed as bought before the worker takes it up
- **THEN** no search is spent, and the answer says why

### Requirement: What a product reports can be chosen

The system SHALL let the user choose for each product whether a reached target is reported once or every new offer, and whether a new lowest price and a fall in price are reported as well.

A choice MUST take effect at once and for the next run, MUST be reversible in one step, and MUST change nothing but what was chosen. Products that existed before keep reporting a reached target once and nothing else.

#### Scenario: One choice leaves the others alone

- **WHEN** a product reports every new offer and the user adds the lowest price
- **THEN** it reports both

#### Scenario: Unknown choice

- **WHEN** a request names a value that is not on offer, such as a fall from 3 percent on
- **THEN** it is refused and nothing changes

#### Scenario: Product from before

- **WHEN** a product was created before this choice existed
- **THEN** it reports a reached target once, as it did
