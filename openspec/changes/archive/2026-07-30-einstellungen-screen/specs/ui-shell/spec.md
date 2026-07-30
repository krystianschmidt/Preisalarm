## MODIFIED Requirements

### Requirement: Navigation entries for unbuilt screens

The system SHALL show navigation entries for screens that do not exist yet without presenting them as working links, so the shell matches the intended final structure without misleading the user.

An entry whose screen is not built MUST be visibly distinguishable from an available one and MUST NOT navigate to a broken route.

The converse holds and is the failure this pairing exists to prevent: an entry whose screen **is** built MUST be navigable. An unavailable marking that outlives the screen it described is the same defect pointing the other way — it tells the user a working part of the system does not exist, and it is harder to notice, because nothing breaks.

#### Scenario: Unbuilt screen entry

- **WHEN** the sidebar renders an entry for a screen that is not yet implemented
- **THEN** the entry is visibly marked as unavailable
- **AND** activating it does not navigate to a missing route

#### Scenario: Built screen entry is navigable

- **WHEN** the sidebar renders an entry for a screen that exists
- **THEN** the entry navigates to it and carries no unavailable marking
