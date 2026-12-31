## MODIFIED Requirements

### Requirement: Unresolved price unit is shown as unresolved

The system SHALL present an offer whose price unit could not be resolved as not comparable, with the reason, and MUST NOT display a per-unit price, a delta, or a target-reached state for it.

Presenting an unresolved offer as though its price were comparable would carry the silent-wrong-answer failure the matching layer exists to prevent all the way to the user.

It MUST NOT be presented as waiting for a review unless a question about it is open. The review queue holds the questions there are, and a mark that points to a question nobody can find is a dead end.

#### Scenario: Offer with an unknown unit verdict

- **WHEN** an offer whose unit resolution returned unknown is displayed
- **THEN** it is marked as not comparable and the reason is stated
- **AND** no per-unit price, delta, or target-reached indicator is shown for it

#### Scenario: Product whose only offers are unresolved

- **WHEN** every offer for a product is unresolved
- **THEN** the product shows no current price and is presented as awaiting clarification rather than as having no offers

## ADDED Requirements

### Requirement: Shipping is named as missing

The system SHALL say, where it lists a product's current offers, that their prices do not include shipping. The search names no shipping cost; none of 160 real offers carried one. A reader who finds a higher total in the shop must not take the difference for an error.

#### Scenario: Offers listed

- **WHEN** a product's current offers are shown
- **THEN** the list says that shipping is not included

#### Scenario: Nothing listed

- **WHEN** there is no current offer
- **THEN** nothing is said about shipping
