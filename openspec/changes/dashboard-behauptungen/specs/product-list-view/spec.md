## MODIFIED Requirements

### Requirement: Dashboard summary

The system SHALL present a dashboard summarising the tracked portfolio: how many products are actively tracked, how many have reached their target, how many reviews are outstanding, and the distance between current prices and targets.

Each summary figure MUST be derived from stored data, never hard-coded, and MUST link to the surface where the underlying items can be seen.

A figure drawn from a **subset** of the portfolio MUST say so. The distance-to-target total necessarily omits any product it cannot compare: one tracked without a target, one with no measurement yet, and one whose offers all have an unresolved unit. Each omission is individually correct — there is no gap to a target that does not exist — but a total presented without its scope reads as the whole portfolio, and the reader has no way to tell that it is not.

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

The system SHALL surface, on the dashboard, the products that need the user's attention: those with outstanding review items, those whose price has moved away from the target, and those whose offers cannot yet be attributed.

An empty attention list MUST be presented as a positive state rather than as missing content.

Each reason MUST be stated with the product, because the three call for different responses: a review is answered, a rising price is watched, and an unattributable offer means the product's own specification may need sharpening.

A product with more than one reason MUST appear once per reason. Two reasons are two things to do, and collapsing them into one entry would hide whichever the reader did not act on.

The failure mode of this list is silence. A product that should have been surfaced and was not produces no error and appears nowhere — so every reason that can put a product on this list MUST be exercised.

#### Scenario: Product with an open review appears

- **WHEN** a product has an outstanding review item
- **THEN** it appears in the attention list with the reason stated

#### Scenario: Product whose price has risen appears

- **WHEN** a product's price trend is upward and it has not reached its target
- **THEN** it appears in the attention list, with the distance to its target where one is known

#### Scenario: A risen price that reached its target does not appear

- **WHEN** a product's price has risen but is still at or below its target
- **THEN** it is not surfaced, because nothing about it needs attention

#### Scenario: Product with unattributable offers appears

- **WHEN** a product has price history but no offer whose unit could be resolved
- **THEN** it appears in the attention list with that as the stated reason

#### Scenario: A product with two reasons appears twice

- **WHEN** one product has both an outstanding review and unattributable offers
- **THEN** it appears once for each reason, because each needs its own response

#### Scenario: Nothing needs attention

- **WHEN** no reviews are open, no price has risen and every offer could be attributed
- **THEN** the list states that nothing needs attention
