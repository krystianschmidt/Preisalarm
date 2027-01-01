## ADDED Requirements

### Requirement: Offers and models are kept beside the price history

The system SHALL store, per product, every offer found as it looked the last time, with when it was first and last seen, whether it is still current, what the assistant read out of it, and what became of it.

The price history says what was measured, this says what there is. It is kept for offers that do not fit as well. That is how a changed rule applies without another search, and how the user sees what was sorted out.

What is remembered about a model beyond its offers, such as an exclusion or tests that were fetched, MUST be stored per product and model. All of it goes with the product when that is deleted.

A stored offer that cannot be read MUST be left out rather than break the page. The next search replaces it.

#### Scenario: Seen again

- **WHEN** an offer on record is found again
- **THEN** its entry is updated and no second one is created

#### Scenario: Price and shipping

- **WHEN** an offer states its shipping
- **THEN** the price point holds what has to be paid, and how much of it is shipping

#### Scenario: Deleted with the product

- **WHEN** a product is deleted
- **THEN** its offers and what is known about its models are gone as well

### Requirement: Only the user's answers are stored as answers

The system SHALL record a decision about an offer only where the user made it, one per product and offer, with the objections a yes has settled and a quantity only they could tell.

What the rules make of an offer can be worked out at any time. Stored as an answer it would outlive the rule it came from. What an offer is recognised by is its number where the provider's address contains one, otherwise the address, and without one merchant and title.

#### Scenario: Accepted by the rules

- **WHEN** an offer fits without a question
- **THEN** no answer is stored for it

#### Scenario: Said again

- **WHEN** the user decides about an offer they have decided about before
- **THEN** the new answer takes the place of the old one

#### Scenario: Records from before

- **WHEN** a database is updated in which the filter's own verdicts were stored as answers
- **THEN** they are removed, and every answer the user gave is kept

### Requirement: The use of the language model is recorded as it happens

The system SHALL store every answer of the language model with its time, its purpose, the model and the tokens read and written, and nothing of what was asked or answered.

It is the one thing here that costs money, and the monthly limit is checked against it.

#### Scenario: An answer arrives

- **WHEN** the provider answers a request
- **THEN** its use is recorded, also when the answer could not be used

## REMOVED Requirements

### Requirement: Match deduplication

**Reason**: The table held what the filter decided and what the user said in one column, and nobody could tell them apart. Repeats of an offer are recognised where offers are stored.
**Migration**: The update keeps the user's answers and removes the filter's.
