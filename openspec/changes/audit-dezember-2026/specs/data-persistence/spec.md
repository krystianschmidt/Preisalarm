## MODIFIED Requirements

### Requirement: Match deduplication

The system SHALL record one match per product and offer, updating it when the same offer is seen again rather than accumulating duplicates, so that a repeated offer does not re-enter the review queue on every run.

A match MUST carry the product, the merchant, what the offer is recognised by, a last-seen timestamp, and an accepted-or-rejected decision. Seeing a known offer again MUST update the last-seen timestamp and leave the decision intact. What an offer is recognised by is its number where the provider's address contains one, and otherwise the address; the address as such stands on the price point.

A match MAY additionally carry a bundle count, but **only one a user supplied** while answering a review. A count the resolver derived MUST NOT be stored here: it would be re-derived identically on the next run, and storing it would turn a derivation into configuration. Absent MUST mean "resolve it the usual way", never a default of one.

#### Scenario: Known offer updates rather than duplicates

- **WHEN** an offer already recorded as a match for a product is encountered again
- **THEN** the existing match's last-seen timestamp is updated
- **AND** no second match row is created for that product and offer

#### Scenario: Rejected offer stays rejected

- **WHEN** an offer previously decided as rejected is encountered again
- **THEN** the recorded decision remains rejected

#### Scenario: Only a user-supplied unit is stored

- **WHEN** an offer whose unit the resolver determined is recorded as a match
- **THEN** no bundle count is stored on it
