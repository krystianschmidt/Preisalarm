## MODIFIED Requirements

### Requirement: A decided offer keeps its decision on later runs

The system SHALL treat an offer the user confirmed as accepted on subsequent runs, and one the user rejected as producing nothing, **for as long as the specification that decision was made under is in force**.

An offer confirmed once is a decision about that offer, and a product's price history is only continuous if the offer keeps producing price points. Suppressing the question but also dropping the offer would answer the queue's problem by opening a gap in the data — the confirmation would silence the system rather than teach it, and the gap would begin on the day the user was helpful.

A count the user supplied for an offer whose unit could not be resolved MUST be reused on later runs. That unit will be unresolvable again, so without it the offer could never be recorded a second time.

The recorded decision is consulted **before** the filter runs, which is what makes it decisive. That is also why it MUST NOT outlive the specification it was made under: a decision made while the specification could decide nothing would otherwise stand permanently, and every constraint added afterwards would be stored, displayed, and never applied to that offer. When the specification's matching fields change, the recorded decisions are discarded and the offers are classified again — which is not the same as being asked about again, because a specification that now discriminates decides most of them silently.

#### Scenario: Confirmed offer keeps producing price points

- **WHEN** an offer the user confirmed is seen again in a later run
- **THEN** a price point is recorded for it

#### Scenario: One per run, for a confirmed offer too

- **WHEN** several of a product's queries return the same confirmed offer in one run
- **THEN** one price point is recorded, as for any other offer

#### Scenario: Supplied unit is reused

- **WHEN** a confirmed offer whose unit the user supplied is seen again
- **THEN** the recorded price point uses that count

#### Scenario: Rejected offer produces nothing

- **WHEN** an offer the user rejected is seen again in a later run
- **THEN** no price point, match or review item is created for it

#### Scenario: A sharpened specification is applied to a previously accepted offer

- **WHEN** a constraint the offer does not satisfy is added to the specification and the offer is seen again
- **THEN** it is classified under the new specification and not carried forward as accepted

#### Scenario: A loosened specification is applied to an offer the user rejected

- **WHEN** a constraint is removed from the specification and an offer the user had rejected is seen again
- **THEN** it is classified under the new specification and not carried forward as rejected

#### Scenario: A change the filter cannot see keeps the decisions

- **WHEN** only the product's title or price threshold changed since the decision was recorded
- **THEN** the decision still stands and the offer is not classified again
