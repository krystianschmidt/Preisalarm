## ADDED Requirements

### Requirement: No search is offered when none is left

The system SHALL say in place of a search button that the month's searches are used up and when it goes on, once the provider has stated that none is left.

The button would lead to a refusal. The statement ends with the day of renewal: the provider's last figure is then older than the new month. What costs no search stays on offer.

#### Scenario: None left

- **WHEN** the provider states 0 searches left and the renewal is in a week
- **THEN** no button to search is offered, and the page names the day

#### Scenario: Day of renewal

- **WHEN** the day of renewal has come and the provider has not been asked again
- **THEN** searching is offered

#### Scenario: Nothing known

- **WHEN** the provider has not stated anything yet
- **THEN** searching is offered
