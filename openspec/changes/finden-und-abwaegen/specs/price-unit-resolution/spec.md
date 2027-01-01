## ADDED Requirements

### Requirement: The quantity is asked for only where it changes the price

The system SHALL take the count a title states as it stands when a single item is wanted, however large it is.

Whoever wants one pays for the whole pack. No answer to the question how many are in it would change that price, so there is nothing to ask.

#### Scenario: A bulk order

- **WHEN** one item is wanted and a title reads „25x … mit Logo bedrucken“ at 8265.44 €
- **THEN** the offer is compared at 8265.44 €, shown as covering 25 pieces, and raises no question

#### Scenario: Several are wanted

- **WHEN** four items are wanted and a title states a count that no set has
- **THEN** the unit stays unresolved and is asked about

### Requirement: What comes along is not counted

The system SHALL ignore a count that belongs to something added to the goods.

„mit 50 Stück Backpapier“ says nothing about how many fryers the price covers. Taken as a quantity it divides the price of one by what lies in its box.

#### Scenario: Accessories in the box

- **WHEN** a title reads „Heißluftfritteuse 9 L, mit 50 Stück Backpapier“
- **THEN** the offer is one piece

#### Scenario: A pack of the goods themselves

- **WHEN** a title reads „Reifenpaket mit 4 Stück Winterreifen“
- **THEN** the offer covers four pieces
