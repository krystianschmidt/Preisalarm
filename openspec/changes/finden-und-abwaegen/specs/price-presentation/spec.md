## ADDED Requirements

### Requirement: Shipping belongs to the price where it is known

The system SHALL count the shipping cost into an offer's price wherever the source states it, and MUST say of every offer whether shipping is included, free, or not stated.

What is paid in the end is what gets compared. An amount nobody stated MUST NOT be guessed.

#### Scenario: Shipping stated

- **WHEN** an offer costs 59 € and 5.49 € for shipping
- **THEN** it is compared, recorded and announced at 64.49 €, and the list says how much of that is shipping

#### Scenario: Shipping not stated

- **WHEN** the source does not mention shipping
- **THEN** the price stands as it is and the list says that shipping is not stated

## REMOVED Requirements

### Requirement: Shipping is named as missing

**Reason**: Two of the sources name the cost. A general remark that it is missing would be wrong beside every offer where it is not.
**Migration**: None. The remark is now made beside each offer it applies to.
