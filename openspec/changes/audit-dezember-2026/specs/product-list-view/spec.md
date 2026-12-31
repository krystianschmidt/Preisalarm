## MODIFIED Requirements

### Requirement: Dashboard summary

The system SHALL present a dashboard summarising the tracked portfolio: how many products are actively tracked, how many have reached their target, how many reviews are outstanding, and the distance between current prices and targets.

Each summary figure MUST be derived from stored data, never hard-coded, and MUST link to the surface where the underlying items can be seen.

The distance to the targets is what the purchases cost above them, so each product MUST contribute for the whole quantity the user wants. A target per item is exceeded once per item: 0,99 € per bulb is 5,94 € for six. Amounts in different currencies have no sum; the figure MUST be drawn from one currency, the most common one, and products in another MUST be treated as omitted.

A figure drawn from a **subset** of the portfolio MUST say so. The distance-to-target total necessarily omits any product it cannot compare: one tracked without a target, one with no measurement yet, one whose offers all have an unresolved unit, and one priced in another currency. Each omission is individually correct — there is no gap to a target that does not exist — but a total presented without its scope reads as the whole portfolio, and the reader has no way to tell that it is not.

The omission MUST NOT be closed by counting an incomparable product as zero, and MUST NOT be closed by estimating a contribution for it. The first hides the exclusion instead of stating it; the second invents a number.

A figure that omits nothing MUST NOT be qualified. A scope printed on every dashboard is read on none of them, and this one has to be noticed on the day it changes.

#### Scenario: Summary reflects stored data

- **WHEN** the dashboard is rendered with two active products, one paused, one reached target and one open review
- **THEN** the active count reads 2, the reached count reads 1, and the open review count reads 1

#### Scenario: Summary figure links onward

- **WHEN** the outstanding-reviews figure is activated
- **THEN** the user is taken to the surface listing those reviews

#### Scenario: Saving potential excludes reached products

- **WHEN** the total distance to targets is computed
- **THEN** products already at or below their target contribute nothing

#### Scenario: A target per item counts for every item

- **WHEN** a product wants six items, its target is 4,50 € per item and its price is 5,49 € per item
- **THEN** it contributes 5,94 € to the distance-to-target figure

#### Scenario: Two currencies are not added up

- **WHEN** two products priced in EUR and one priced in CHF are above their targets
- **THEN** the figure is the sum of the two in EUR
- **AND** the screen states that it was not drawn from all products

#### Scenario: A product without a target is not in the total

- **WHEN** a product is tracked without a price target
- **THEN** it contributes nothing to the distance-to-target figure, because it has no target to be short of

#### Scenario: A product with no comparable price is not in the total

- **WHEN** a product has price history but no comparable value, because every offer's unit is unresolved
- **THEN** it contributes nothing to the distance-to-target figure

#### Scenario: The total states how much of the portfolio it covers

- **WHEN** the distance-to-target figure is displayed and some products are not in it
- **THEN** the screen states how many products the figure was drawn from, rather than presenting it as the whole portfolio

#### Scenario: An omitted product is not counted as zero

- **WHEN** a product cannot be compared to a target
- **THEN** it is left out of the figure rather than added as a zero contribution

#### Scenario: A complete figure is not qualified

- **WHEN** every product is in the distance-to-target figure
- **THEN** no coverage is stated, because there is nothing to qualify

### Requirement: Attention list

The system SHALL surface, on the dashboard, the products that need the user's attention: those with outstanding review items, those whose price has risen, and those whose offers cannot yet be attributed.

A price has risen when the latest measurement is dearer than the one before it. Comparing the first recorded price with the last says nothing about today: a product that became dearer in spring would stay on the list for months. A paused product's price is no news either, because nothing measures it.

An empty attention list MUST be presented as a positive state rather than as missing content.

Each reason MUST be stated with the product, because the three call for different responses: a review is answered, a rising price is watched, and an unattributable offer means the product's own specification may need sharpening.

A product with more than one reason MUST appear once per reason. Two reasons are two things to do, and collapsing them into one entry would hide whichever the reader did not act on.

The failure mode of this list is silence. A product that should have been surfaced and was not produces no error and appears nowhere — so every reason that can put a product on this list MUST be exercised.

#### Scenario: Product with an open review appears

- **WHEN** a product has an outstanding review item
- **THEN** it appears in the attention list with the reason stated

#### Scenario: Product whose price has risen appears

- **WHEN** the latest run found an active product dearer than the one before, and it has not reached its target
- **THEN** it appears in the attention list, with the distance to its target where one is known

#### Scenario: A rise long past does not appear

- **WHEN** a product costs more than at its first measurement, and the last two measurements are equal
- **THEN** it is not surfaced for its price

#### Scenario: A risen price that reached its target does not appear

- **WHEN** a product's price has risen but is still at or below its target
- **THEN** it is not surfaced, because nothing about it needs attention

#### Scenario: A paused product is not news

- **WHEN** a paused product's last measurement was dearer than the one before
- **THEN** it is not surfaced for its price

#### Scenario: Product with unattributable offers appears

- **WHEN** a product has price history but no offer whose unit could be resolved
- **THEN** it appears in the attention list with that as the stated reason

#### Scenario: A product with two reasons appears twice

- **WHEN** one product has both an outstanding review and unattributable offers
- **THEN** it appears once for each reason, because each needs its own response

#### Scenario: Nothing needs attention

- **WHEN** no reviews are open, no price has risen and every offer could be attributed
- **THEN** the list states that nothing needs attention

### Requirement: Watchlist table

The system SHALL present all tracked products in a table showing, per product: title, type, status, current price, target, delta, a price-history sparkline, and when the current price was measured.

The moment shown MUST be that of the price and not that of the last run. A run that finds nothing leaves the price standing, and its date beside an old price would vouch for a price nobody saw that day.

A product with no recorded price MUST show that its price is not yet known rather than showing a zero or an empty cell.

A paused product MUST read as paused whatever else is true of it. Shown as having reached its target it invites a purchase at a price nothing checks any more.

**A product that has been searched and matched nothing MUST be distinguishable in the list from one that has not been searched yet.** The list is where products are compared, so it is the surface where "this one has produced nothing across six runs while the others produce prices" can be noticed without already suspecting it. On the detail screen the distinction is only reachable by someone who went looking.

The list states *that* it happened, not why. The rules that rejected the offers belong on the detail screen; here the two states must simply not read alike.

Where such a state is shown, it MUST carry the number of recorded runs it was drawn from, because the records begin at an arbitrary date and say nothing about the runs before it.

#### Scenario: Product row shows its figures

- **WHEN** a tracked product with price history is listed
- **THEN** its row shows the current price, the target, the delta, and a sparkline of its history

#### Scenario: Runs that found nothing do not renew a price

- **WHEN** a product's price was measured on Monday and the runs since then recorded nothing for it
- **THEN** its row states Monday

#### Scenario: Product without price history

- **WHEN** a product has no recorded price points
- **THEN** its row states that no price is known yet and shows no sparkline

#### Scenario: Row states are visually distinct

- **WHEN** the table contains a product that reached its target and a paused product
- **THEN** each is visually distinguishable from an ordinary active row

#### Scenario: Paused at its target

- **WHEN** a paused product's last price is below its target
- **THEN** its row reads as paused

#### Scenario: Searched-and-empty is distinguishable from not-yet-searched

- **WHEN** the list contains a newly created product and one that has matched nothing across several runs
- **THEN** the two rows do not read the same

#### Scenario: Every measurement withdrawn

- **WHEN** the only measurements of a product were withdrawn by the user
- **THEN** its row says so, and does not say that the product was never searched

#### Scenario: The count of runs is stated

- **WHEN** a row states that a product has produced nothing
- **THEN** how many recorded runs that covers is stated with it

#### Scenario: The list diagnoses nothing

- **WHEN** a product has matched nothing
- **THEN** the row says so without naming a cause or a remedy

#### Scenario: The row agrees with the detail screen

- **WHEN** a product has an unanswered question but no run record
- **THEN** its row reports it as awaiting an answer, matching what opening it would say

### Requirement: Filtering, searching and sorting the watchlist

The system SHALL let the user narrow the watchlist by status and by product type, search it by title, and sort it.

Filtering MUST NOT lose the user's other criteria: applying a status filter keeps any active search term and type filter, including one that is still being typed. A filter combination matching nothing MUST be distinguishable from having no products at all.

The choice MUST be held in the page's address, so that a filtered view can be linked and survives a reload. An address is typed, cut off and repeated by people and programs: a value the list does not know, or one given twice, MUST count as not given and MUST NOT fail the page.

Sorting by a value MUST use the value and not its formatted text. A product without that value has none to be ordered by and comes last.

#### Scenario: Status filter applied

- **WHEN** the paused filter is selected
- **THEN** only paused products are listed

#### Scenario: Search combined with a filter

- **WHEN** a search term is entered while a type filter is active
- **THEN** the result satisfies both criteria

#### Scenario: Filter chosen while typing

- **WHEN** the user types a search term and chooses a status before confirming the term
- **THEN** the result satisfies both criteria

#### Scenario: Filter matches nothing

- **WHEN** the active filter combination matches no product
- **THEN** the screen says no product matches the filter and offers to reset it
- **AND** does not show the first-use empty state

#### Scenario: Sorting by distance to target

- **WHEN** the user sorts by delta
- **THEN** products are ordered by the size of their distance from the target

#### Scenario: Sorting by measurement across a month's end

- **WHEN** the user sorts by the last measurement, and the products were measured on 28.11., 02.12. and never
- **THEN** they are listed in the order 02.12., 28.11., never

#### Scenario: Unreadable address

- **WHEN** the list is requested with an unknown status, or with the same parameter twice
- **THEN** the page is shown, with the unknown value ignored

### Requirement: Row actions in the watchlist

The system SHALL offer per-product actions directly from the watchlist, so a product can be paused or removed without first opening its detail screen.

The actions menu MUST offer pausing or resuming as appropriate to the product's current state, opening the detail screen, and deleting. Activating the menu MUST NOT also activate the row's own navigation.

An open menu MUST be completely visible and usable in every row, including the last one. It MUST close when anything else is clicked or reached with the keyboard, and give the focus back to the button that opened it.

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

#### Scenario: Menu of the last row

- **WHEN** the actions menu of the last row is opened
- **THEN** none of its entries is cut off or covered

#### Scenario: Closed with the keyboard

- **WHEN** the menu is open and Escape is pressed
- **THEN** it closes and the focus is on the button that opened it

### Requirement: Destructive actions are confirmed and reversible where possible

The system SHALL require confirmation before an irreversible action and SHALL offer to undo a reversible one.

Deleting a product is irreversible — its price history cannot be re-measured — and MUST be confirmed. Pausing is reversible and MUST NOT require confirmation, but SHOULD be undoable immediately after the fact.

The confirmation MUST be a modal dialog: the page behind it cannot be reached by mouse or keyboard while it is open, the focus starts on the action that changes nothing, and it returns to where it was.

An action or an undo that fails MUST say so. Told nothing, the user believes that it worked.

#### Scenario: Deletion confirmed before it happens

- **WHEN** the user chooses to delete a product
- **THEN** a confirmation naming the product is shown before anything is removed

#### Scenario: Deletion abandoned

- **WHEN** the user dismisses the confirmation
- **THEN** the product and its history remain untouched

#### Scenario: Keyboard stays in the dialog

- **WHEN** the confirmation is open and the user moves on with the Tab key
- **THEN** the focus does not reach a control of the page behind it

#### Scenario: Pause is immediate and undoable

- **WHEN** the user pauses a product
- **THEN** it is paused straight away without a confirmation step
- **AND** an undo affordance is offered immediately afterwards

#### Scenario: Undo that fails

- **WHEN** the user chooses the undo and the server refuses it or cannot be reached
- **THEN** a message says so

## ADDED Requirements

### Requirement: Reached targets state since when

The system SHALL list the products that are at or below their target with the date since which they have been so without a break, the most recent first.

The moment of the last measurement is not that date. A target reached three weeks ago would present itself as this morning's news after every run.

#### Scenario: Below the target for weeks

- **WHEN** a product went below its target on 5 December and every run since then found it below
- **THEN** it is listed with 5 December

#### Scenario: Above the target in between

- **WHEN** a product was below its target, rose above it, and came back below on 20 December
- **THEN** it is listed with 20 December
