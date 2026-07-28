## ADDED Requirements

### Requirement: Row actions in the watchlist

The system SHALL offer per-product actions directly from the watchlist, so a product can be paused or removed without first opening its detail screen.

The actions menu MUST offer pausing or resuming as appropriate to the product's current state, opening the detail screen, and deleting. Activating the menu MUST NOT also activate the row's own navigation.

#### Scenario: Actions menu opened without navigating

- **WHEN** the user activates a row's actions menu
- **THEN** the menu opens
- **AND** the user is not navigated to the product's detail screen

#### Scenario: Action offered matches product state

- **WHEN** the actions menu is opened for a paused product
- **THEN** it offers resuming rather than pausing

#### Scenario: One menu at a time

- **WHEN** the user opens a second row's actions menu
- **THEN** the previously open menu closes

### Requirement: Watchlist reflects a completed mutation

The system SHALL update the watchlist to the new state after a mutation, without the user reloading the page.

A pause MUST update the row's status and its visual treatment. A deletion MUST remove the row. Any active filter, search term and sort order MUST survive the update — a user filtering to paused products and pausing one more should not lose their filter.

#### Scenario: Paused product updates in place

- **WHEN** the user pauses a product from its row
- **THEN** the row's status badge and muted treatment update without a reload

#### Scenario: Deleted product leaves the table

- **WHEN** the user deletes a product and confirms
- **THEN** its row disappears from the table

#### Scenario: Filters survive a mutation

- **WHEN** a mutation completes while a status filter and a search term are active
- **THEN** both are still applied afterwards

### Requirement: Destructive actions are confirmed and reversible where possible

The system SHALL require confirmation before an irreversible action and SHALL offer to undo a reversible one.

Deleting a product is irreversible — its price history cannot be re-measured — and MUST be confirmed. Pausing is reversible and MUST NOT require confirmation, but SHOULD be undoable immediately after the fact.

#### Scenario: Deletion confirmed before it happens

- **WHEN** the user chooses to delete a product
- **THEN** a confirmation naming the product is shown before anything is removed

#### Scenario: Deletion abandoned

- **WHEN** the user dismisses the confirmation
- **THEN** the product and its history remain untouched

#### Scenario: Pause is immediate and undoable

- **WHEN** the user pauses a product
- **THEN** it is paused straight away without a confirmation step
- **AND** an undo affordance is offered immediately afterwards
