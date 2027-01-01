## ADDED Requirements

### Requirement: A price is weighed against quality

The system SHALL order a product's offers by price and quality together, as far as the user wants it: the price alone, both, or quality first.

What counts is known about the product or its seller: stars and how many people gave them, tests, the standing of the brand, brands the user prefers, and the record of a private seller. Few ratings MUST count less than many. What nobody has said anything about MUST be taken as average rather than as bad. Where the assistant has read a title and found no brand in it, that MUST count against the offer and be said.

Used goods MUST have to be cheaper than new ones to rank with them.

#### Scenario: Well rated for a little more

- **WHEN** a model with many good ratings costs a little more than an unrated one and both count
- **THEN** the well rated one is ranked first

#### Scenario: Only the price

- **WHEN** the product is set to count the price alone
- **THEN** the offers are ordered by price and nothing is recommended above the cheapest

#### Scenario: No brand in the title

- **WHEN** an offer's title names no brand and one of a plain make costs hardly more
- **THEN** the one with a make is ranked first

#### Scenario: Five stars from three people

- **WHEN** one model has five stars from three people and another 4.6 from a thousand
- **THEN** the second counts as the better rated

### Requirement: The weighing never touches a figure

The system SHALL use the weighing for the order and the recommendation alone.

Target, history and notification MUST go by the price as it is. A price is a fact and this is an opinion, whose weights were chosen and not measured. The weight itself MUST NOT be shown as if it were an amount.

#### Scenario: The cheapest decides about the alert

- **WHEN** the recommended offer is above the target and a cheaper one is below it
- **THEN** the target is reached

### Requirement: A recommendation gives its reasons

The system SHALL state, for every recommended offer, what speaks for and against it, and by how much it is dearer than the cheapest.

Where nothing is known, that MUST be said. Beside the recommendation the cheapest offer MUST be shown, for a kind of product the best rated model, and the best offer of the other condition, so that nobody who wants only new or only used has to look for it. An offer that takes several of these places is shown once.

#### Scenario: Dearer than the cheapest

- **WHEN** the recommended offer is not the cheapest
- **THEN** its card names the surcharge and at least one reason

#### Scenario: New instead of used

- **WHEN** a new offer is recommended although a used one is cheaper
- **THEN** the card says that it is new instead of used

#### Scenario: The cheapest is the best

- **WHEN** the recommended offer is the cheapest as well
- **THEN** it is shown once
