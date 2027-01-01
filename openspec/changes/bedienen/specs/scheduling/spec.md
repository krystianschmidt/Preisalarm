## ADDED Requirements

### Requirement: A standstill is reported once per cause

The system SHALL tell the user when the planned searches bring nothing any more: because no searches are left, because the provider refuses the key or none is set, or because not one search was answered.

Left unsaid, its only symptom is silence, and that is also what a price above the target sounds like.

One message per cause MUST be sent and no second one while it lasts, across restarts. Where no search was answered, it MUST wait for the second run in a row, because a single one may have been the network for a minute. Undelivered, it is still to be told, and the next run tries again. A search somebody asked for MUST NOT cause a message: they are looking at its answer. The first search that works ends the matter.

While it lasts, the start page MUST say the same.

#### Scenario: No searches left

- **WHEN** a planned run is refused because the month's searches are used up
- **THEN** one message says so and when it goes on, and the start page says the same

#### Scenario: Still none on the next day

- **WHEN** the next planned run is refused for the same reason
- **THEN** no further message is sent

#### Scenario: One run without an answer

- **WHEN** not one search of a planned run was answered, and the run before it was fine
- **THEN** no message is sent yet

#### Scenario: Two runs without an answer

- **WHEN** the next planned run is not answered either
- **THEN** one message says so

#### Scenario: Works again

- **WHEN** a search is answered
- **THEN** the notice disappears, and the same cause would be reported anew

#### Scenario: Asked for by hand

- **WHEN** a search on request fails because the key is refused
- **THEN** the page says why, and no message is sent
