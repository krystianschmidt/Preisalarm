# product-detail-view

## Purpose

The single-product deep view. Covers the price-history chart with its target line and range selection, the current-offers list, the specification display, and the alert configuration display.

The chart is where getting the comparison basis wrong is invisible and expensive, so plotted values and the target line must always share a basis.

## Requirements

### Requirement: Product header and key figures

The system SHALL present, for a single product, its title, type, status, and a row of key figures: best current price, target, distance to target, lowest price ever recorded, and the number of distinct merchants observed.

Figures that cannot be computed from stored data MUST be shown as unknown rather than as zero.

#### Scenario: Key figures for a product with history

- **WHEN** a product with recorded price points is opened
- **THEN** the best current price, the lowest recorded price, and the merchant count are computed from those points

#### Scenario: Product with no price points

- **WHEN** a product without any recorded price is opened
- **THEN** the key figures state that no price has been recorded rather than showing zero

### Requirement: Price history chart

The system SHALL plot a product's recorded price points over time, with the target drawn as a horizontal reference line so the distance between them is readable at a glance.

The chart MUST plot stored history, never generated or placeholder data. Points MUST be plotted on the same basis the target uses, so the line and the target line are directly comparable.

#### Scenario: History plotted against the target line

- **WHEN** a product with seven recorded price points and a target is opened
- **THEN** the chart shows those seven points over time and a reference line at the target

#### Scenario: Product without a target

- **WHEN** a product carries no threshold
- **THEN** the chart plots the history without a target line

#### Scenario: Too little history to plot

- **WHEN** a product has fewer than two recorded price points
- **THEN** the chart area explains that history is still being collected rather than rendering an empty plot

#### Scenario: Chart basis matches the target basis

- **WHEN** a product has a total-scope target and offers covering four items
- **THEN** the plotted values and the target line are on the same basis and can be compared directly

### Requirement: Time range selection

The system SHALL let the user restrict the chart to a recent window or view the full recorded history.

Selecting a range that contains no data MUST be distinguishable from a product having no data at all.

#### Scenario: Range narrows the plotted data

- **WHEN** a shorter range is selected
- **THEN** only price points within that window are plotted

#### Scenario: Selected range contains no points

- **WHEN** the selected range contains no recorded points but the product has older history
- **THEN** the chart states that there is no data in this period and the full history remains reachable

### Requirement: Current offers list

The system SHALL list the offers currently recorded for a product, showing per offer: merchant, the offer title as published, its price, the unit that price covers, its match state, when it was last seen, and a link to the merchant.

An offer whose price unit is unresolved MUST be marked as needing review and MUST NOT be presented as a comparable price.

#### Scenario: Verified offer listed

- **WHEN** an accepted offer is listed
- **THEN** it shows the merchant, published title, price, unit, and a link to the shop

#### Scenario: Offer needing review

- **WHEN** an offer with an unresolved unit is listed
- **THEN** it is marked as needing review and shows no comparable price or delta

#### Scenario: No offers recorded

- **WHEN** a product has no current offers
- **THEN** the list states that no matching offers are currently known

#### Scenario: External link leaves the application

- **WHEN** an offer's merchant link is activated
- **THEN** it opens the merchant's page in a new context

### Requirement: Specification display

The system SHALL show the product's stored specification in readable form: its attributes, allowed brands, desired quantity, condition, target and the basis that target uses.

The displayed specification MUST come from the stored specification, so what the user sees is what matching actually uses.

#### Scenario: Category specification displayed

- **WHEN** a category product is opened
- **THEN** its attributes, brand allowlist, quantity, condition and target basis are shown

#### Scenario: Concrete specification displayed

- **WHEN** a concrete product is opened
- **THEN** its type, condition and target are shown without empty category-only fields

#### Scenario: Specification reflects storage

- **WHEN** the stored specification contains a required attribute
- **THEN** that attribute appears in the displayed specification

### Requirement: Alert configuration display

The system SHALL show how alerting is configured for the product: the threshold, the basis it applies to, the delivery channel, and whether alerting is enabled.

Because this change introduces no write path, the configuration MUST be presented as read-only rather than as controls that appear editable but do nothing.

#### Scenario: Alert configuration shown

- **WHEN** a product with a threshold is opened
- **THEN** the threshold, its basis, and the delivery channel are displayed

#### Scenario: Controls are honest about being read-only

- **WHEN** the alert configuration is displayed
- **THEN** it does not present interactive controls that silently discard changes

### Requirement: Unknown product handled

The system SHALL respond to a request for a product that does not exist with a clear not-found state rather than an unhandled error.

#### Scenario: Detail requested for a missing product

- **WHEN** a product identifier that does not exist is requested
- **THEN** a not-found state is shown with a way back to the product list
