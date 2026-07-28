## MODIFIED Requirements

### Requirement: Current offers list

The system SHALL list the offers currently recorded for a product, showing per offer: merchant, the offer title as published, its price, the unit that price covers, its match state, when it was last seen, and a link to the merchant.

An offer whose price unit is unresolved MUST be marked as needing review and MUST NOT be presented as a comparable price.

The stated reason MUST be the actual cause for that offer — markers that contradicted each other, a marker that was absent, a count outside the plausible range, or a missing price. A fixed reason applied to every unresolved offer is a defect: the review queue exists so a user can answer a specific question, and a wrong question wastes the answer.

#### Scenario: Verified offer listed

- **WHEN** an accepted offer is listed
- **THEN** it shows the merchant, published title, price, unit, and a link to the shop

#### Scenario: Offer needing review

- **WHEN** an offer with an unresolved unit is listed
- **THEN** it is marked as needing review and shows no comparable price or delta

#### Scenario: Reason reflects the actual cause

- **WHEN** an offer's unit was unresolved because its markers contradicted each other
- **THEN** the stated reason names conflicting quantity information, not an absent marker

#### Scenario: Missing price distinguished from missing marker

- **WHEN** an offer has no price at all
- **THEN** the stated reason names the missing price rather than an unclear unit

#### Scenario: No offers recorded

- **WHEN** a product has no current offers
- **THEN** the list states that no matching offers are currently known

#### Scenario: External link leaves the application

- **WHEN** an offer's merchant link is activated
- **THEN** it opens the merchant's page in a new context
