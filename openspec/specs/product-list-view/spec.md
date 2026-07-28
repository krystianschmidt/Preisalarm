# product-list-view

## Purpose

The dashboard and watchlist surfaces. Covers the KPI summary, filtering, searching and sorting the tracked products, the per-product summary row including delta and sparkline, and the per-row actions that pause or remove a product.

Every figure derives from stored data — nothing on these screens is hard-coded, which is what separates them from the HTML prototype.

## Requirements

### Requirement: Dashboard summary

The system SHALL present a dashboard summarising the tracked portfolio: how many products are actively tracked, how many have reached their target, how many reviews are outstanding, and the total distance between current prices and targets.

Each summary figure MUST be derived from stored data, never hard-coded, and MUST link to the surface where the underlying items can be seen.

#### Scenario: Summary reflects stored data

- **WHEN** the dashboard is rendered with two active products, one paused, one reached target and one open review
- **THEN** the active count reads 2, the reached count reads 1, and the open review count reads 1

#### Scenario: Summary figure links onward

- **WHEN** the outstanding-reviews figure is activated
- **THEN** the user is taken to the surface listing those reviews

#### Scenario: Saving potential excludes reached products

- **WHEN** the total distance to targets is computed
- **THEN** products already at or below their target contribute nothing

### Requirement: Attention list

The system SHALL surface, on the dashboard, the products that need the user's attention: those with outstanding review items and those whose price has moved away from the target.

An empty attention list MUST be presented as a positive state rather than as missing content.

#### Scenario: Product with an open review appears

- **WHEN** a product has an outstanding review item
- **THEN** it appears in the attention list with the reason stated

#### Scenario: Nothing needs attention

- **WHEN** no reviews are open and no price has risen
- **THEN** the list states that nothing needs attention

### Requirement: Watchlist table

The system SHALL present all tracked products in a table showing, per product: title, type, status, current price, target, delta, a price-history sparkline, and when it was last checked.

A product with no recorded price MUST show that its price is not yet known rather than showing a zero or an empty cell.

#### Scenario: Product row shows its figures

- **WHEN** a tracked product with price history is listed
- **THEN** its row shows the current price, the target, the delta, and a sparkline of its history

#### Scenario: Product without price history

- **WHEN** a product has no recorded price points
- **THEN** its row states that no price is known yet and shows no sparkline

#### Scenario: Row states are visually distinct

- **WHEN** the table contains a product that reached its target and a paused product
- **THEN** each is visually distinguishable from an ordinary active row

### Requirement: Filtering, searching and sorting the watchlist

The system SHALL let the user narrow the watchlist by status and by product type, search it by title, and sort it.

Filtering MUST NOT lose the user's other criteria: applying a status filter keeps any active search term and type filter. A filter combination matching nothing MUST be distinguishable from having no products at all.

#### Scenario: Status filter applied

- **WHEN** the paused filter is selected
- **THEN** only paused products are listed

#### Scenario: Search combined with a filter

- **WHEN** a search term is entered while a type filter is active
- **THEN** the result satisfies both criteria

#### Scenario: Filter matches nothing

- **WHEN** the active filter combination matches no product
- **THEN** the screen says no product matches the filter and offers to reset it
- **AND** does not show the first-use empty state

#### Scenario: Sorting by distance to target

- **WHEN** the user sorts by delta
- **THEN** products are ordered by the size of their distance from the target

### Requirement: Category prices in the list state their unit

The system SHALL apply the unit-labelling rule to every price shown in the dashboard and watchlist, not only on the detail screen.

#### Scenario: Category product in the watchlist

- **WHEN** a product with desired quantity 4 appears in the watchlist
- **THEN** its price states whether it is per item or for the set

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
