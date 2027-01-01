## ADDED Requirements

### Requirement: Nobody is asked about something already bought

The system SHALL leave the questions about a bought product out of the queue and out of every count of open questions.

They are kept: a product that is watched again asks them again.

#### Scenario: Bought with open questions

- **WHEN** a product with three open questions is closed as bought
- **THEN** none of them is listed, and the number in the navigation is three lower

#### Scenario: Watched again

- **WHEN** it is watched again
- **THEN** the three questions are back
