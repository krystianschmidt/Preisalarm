## ADDED Requirements

### Requirement: A schema change keeps the rows that depend on it

The system SHALL apply schema changes in a way that rebuilding a table does not delete the rows referring to it, and MUST verify afterwards that no row refers to one that no longer exists.

To SQLite, dropping a table deletes its rows, and with foreign keys on that cascades. A rebuilt `products` would take the whole price history with it, and the update would report success.

#### Scenario: A table others refer to is rebuilt

- **WHEN** a migration recreates `products` under the same name
- **THEN** every price point, match, review item and alert of every product is still there

#### Scenario: A migration leaves rows without their counterpart

- **WHEN** rows refer to nothing after a migration
- **THEN** the update fails and names the tables concerned
