# product-detail-view

## Purpose

The single-product deep view. Covers the price-history chart with its target line and range selection, the current-offers list, the specification display, the alert configuration, and the actions that change the product itself.

The chart is where getting the comparison basis wrong is invisible and expensive, so plotted values and the target line must always share a basis.

The alert configuration was read-only when this screen was first built, because no write path existed. It is now editable — the underlying rule never changed: a control is either absent or it works.

## Requirements

### Requirement: Product header and key figures

The system SHALL present, for a single product, its title, type, status, and a row of key figures: best current price, target, distance to target, lowest price ever recorded, and the number of distinct merchants observed.

Figures that cannot be computed from stored data MUST be shown as unknown rather than as zero.

**An absent figure MUST say why it is absent**, wherever its absence has more than one cause. A product tracked without a price target and a product that has simply never been measured are different situations calling for different responses — one is a decision already made, the other is waiting. Showing both as the same placeholder tells the reader neither, and the placeholder reads as missing information in the case where nothing is missing at all.

The reason MUST be supplied by whatever prepares the figure, not inferred where it is drawn. What is available at the point of rendering is an absent value; why it is absent is known only where it was computed.

**"Never measured" is itself more than one cause, and the distinction is the sharpest one on this screen.** A product that has not been searched yet is waiting. A product that has been searched repeatedly, returned offers, and had every one of them rejected is not waiting for anything: it will produce nothing until it is changed, while continuing to spend search quota. Both used to read "noch nicht gemessen". The screen MUST tell them apart, and MUST further distinguish a product whose searches returned no offers at all — where the search queries are the thing to look at — from one whose offers were returned and rejected, where the constraints are.

Where offers were rejected, the screen MUST state which rules rejected them and how often, because that is the difference between knowing a product is unproductive and knowing what to change. It MUST NOT state a cause: whether a specification is too narrow or nobody is selling the product this month is not something the records establish, and the screen offers the editor without claiming what is wrong.

**An offer awaiting an answer outranks every one of these**, and it is the one such state that MUST NOT wait for the run records to establish it. A question in the review queue exists only because a run saw the offer, so it is its own evidence — and a product whose questions were recorded before the run records existed would otherwise be reported as never searched while the question from that very search sits unanswered. For the same reason this state carries no count of runs: it is not drawn from them.

Any such figure MUST carry how many recorded runs it was drawn from and the date those records begin, because they begin at an arbitrary point and are absent for every run before that.

#### Scenario: Key figures for a product with history

- **WHEN** a product with recorded price points is opened
- **THEN** the best current price, the lowest recorded price, and the merchant count are computed from those points

#### Scenario: Product with no price points

- **WHEN** a product without any recorded price is opened
- **THEN** the key figures state that no price has been recorded rather than showing zero

#### Scenario: A product without a target says so

- **WHEN** a product tracked without a price target is opened
- **THEN** its target figure states that there is no target, rather than showing the placeholder used for unknown values

#### Scenario: Two causes of absence are told apart

- **WHEN** one figure is absent because the product has no target and another because nothing has been measured
- **THEN** the two are described differently

#### Scenario: The reason travels with the figure

- **WHEN** a figure is prepared for display
- **THEN** what its absence would mean is prepared with it, rather than decided where it is rendered

#### Scenario: Never searched is not the same as nothing matched

- **WHEN** a product that has not yet been searched and a product whose offers were all rejected are opened
- **THEN** each states its own situation, and they do not read the same

#### Scenario: No offers is not the same as no match

- **WHEN** a product's searches returned no offers at all
- **THEN** that is distinguished from a product whose offers were returned and rejected

#### Scenario: The rejecting rules are named

- **WHEN** a product's offers were rejected across recorded runs
- **THEN** the screen states which rules rejected them and how often

#### Scenario: No cause is diagnosed

- **WHEN** a product has matched nothing across every recorded run
- **THEN** the screen reports what happened without asserting that the specification is wrong

#### Scenario: The basis is stated

- **WHEN** a figure drawn from the run records is shown
- **THEN** the number of runs it covers and the date those records begin are shown with it

#### Scenario: An open question is its own evidence

- **WHEN** a product has an unanswered question but no run record at all
- **THEN** it is reported as awaiting an answer, not as never searched

#### Scenario: The waiting state is not drawn from the records

- **WHEN** a product is reported as awaiting an answer
- **THEN** no count of runs is stated with it, because it was not derived from them

#### Scenario: A product with a price is unaffected

- **WHEN** a product has recorded price points
- **THEN** its key figures show them as before, with no empty-state explanation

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

The stated reason MUST be the actual cause for that offer — markers that contradicted each other, a marker that was absent, a count outside the plausible range, or a missing price. A fixed reason applied to every unresolved offer is a defect: the review queue exists so a user can answer a specific question, and a wrong question wastes the answer.

#### Scenario: Verified offer listed

- **WHEN** an accepted offer is listed
- **THEN** it shows the merchant, published title, price, unit, and a link to the shop

#### Scenario: Offer needing review

- **WHEN** an offer with an unresolved unit is listed
- **THEN** it is marked as needing review and shows no comparable price or delta

#### Scenario: Reason reflects the actual cause

- **WHEN** an offer's unit was unresolved because its markers contradicted each other
- **THEN** the stated reason names conflicting quantity information, not an absent marker

#### Scenario: Missing price distinguished from missing marker

- **WHEN** an offer has no price at all
- **THEN** the stated reason names the missing price rather than an unclear unit

#### Scenario: No offers recorded

- **WHEN** a product has no current offers
- **THEN** the list states that no matching offers are currently known

#### Scenario: External link leaves the application

- **WHEN** an offer's merchant link is activated
- **THEN** it opens the merchant's page in a new context

### Requirement: Specification display

The system SHALL show the product's stored specification in readable form: its required and optional attributes, allowed brands, desired quantity, condition, target and the basis that target uses, **its search queries and its match rules**.

The displayed specification MUST come from the stored specification, so what the user sees is what matching actually uses. Optional attributes MUST be visually distinguished from enforced constraints and MUST state that they are descriptive and currently not checked.

Search queries and match rules were previously omitted. That was defensible while nothing could be edited — they are internal detail — and is not once the screen becomes the place a specification is corrected: the queries decide what is searched for at all, and the match rules are where a review answer's learning is deposited. A user asked to sharpen a product cannot do it against a display that hides two of the fields doing the work, and a learned rule that appears nowhere is a constraint the user has no way to notice, review, or withdraw.

#### Scenario: Category specification displayed

- **WHEN** a category product is opened
- **THEN** its attributes, brand allowlist, quantity, condition and target basis are shown

#### Scenario: Concrete specification displayed

- **WHEN** a concrete product is opened
- **THEN** its type, condition and target are shown without empty category-only fields

#### Scenario: Specification reflects storage

- **WHEN** the stored specification contains a required attribute
- **THEN** that attribute appears in the displayed specification

#### Scenario: Optional attributes remain visible and honest

- **WHEN** the stored specification contains one or more optional attributes
- **THEN** every optional key and value appears in the ordinary read view as descriptive and not checked

#### Scenario: No empty optional group

- **WHEN** the stored specification contains no optional attribute
- **THEN** the read view does not render an empty descriptive-attributes group

#### Scenario: Search queries visible

- **WHEN** a product is opened
- **THEN** the queries its runs search for are shown

#### Scenario: Learned match rules visible

- **WHEN** a review answer has added a match rule to the specification
- **THEN** that rule appears in the displayed specification

### Requirement: The specification is edited where it is displayed

The system SHALL offer editing of the specification on the product detail screen, on the same surface that displays it.

This is where the review queue's specification question sends the user, and it is the only screen that already shows what a specification contains. A separate editing route would put the current values and the fields that change them on different screens, so the user would be editing from memory.

A control is either absent or it works: fields the system cannot honour — the product's type — MUST be shown as fixed rather than rendered editable and refused on save.

#### Scenario: Editing reachable from the specification

- **WHEN** a product is opened
- **THEN** its specification can be edited from that screen

#### Scenario: Current values are the starting point

- **WHEN** the editing surface is opened
- **THEN** it is populated from the stored specification

#### Scenario: Fixed fields are not offered as editable

- **WHEN** the editing surface is shown
- **THEN** the product's type is presented as fixed rather than as an editable field that would be refused

#### Scenario: A rejected edit says which field

- **WHEN** an edit is refused
- **THEN** the message names the field and the previous values remain on screen

### Requirement: Alert configuration display

The system SHALL show how alerting is configured for the product: the threshold, the basis it applies to, the delivery channel, and whether alerting is enabled.

The threshold amount, the basis it applies to, and whether alerting is enabled MUST be editable. Any control that is present MUST actually take effect — a control that appears editable and silently discards changes is a defect, and so is a value the user can see is wrong but cannot correct.

The delivery channel remains read-only until a second channel exists to choose between.

#### Scenario: Alert configuration shown

- **WHEN** a product with a threshold is opened
- **THEN** the threshold, its basis, and the delivery channel are displayed

#### Scenario: Threshold edited from the detail screen

- **WHEN** the user changes the threshold amount and confirms
- **THEN** the new amount is stored and the screen shows it without a manual reload

#### Scenario: Basis switched from the detail screen

- **WHEN** the user switches the threshold basis between per item and per set
- **THEN** the new basis is stored
- **AND** the displayed price and its unit label reflect the new basis

#### Scenario: Alerting switched off

- **WHEN** the user disables alerting
- **THEN** the product continues to be tracked and the screen shows alerting as inactive

#### Scenario: Invalid input does not reach storage

- **WHEN** the user submits an invalid threshold amount
- **THEN** an error naming the field is shown and the stored configuration is unchanged

### Requirement: Unknown product handled

The system SHALL respond to a request for a product that does not exist with a clear not-found state rather than an unhandled error.

#### Scenario: Detail requested for a missing product

- **WHEN** a product identifier that does not exist is requested
- **THEN** a not-found state is shown with a way back to the product list

### Requirement: Product actions on the detail screen

The system SHALL offer, on a product's detail screen, the actions that change the product itself: pausing or resuming tracking, and deleting the product.

The available action MUST reflect current state — a paused product offers resuming, an active one offers pausing. Deletion MUST require confirmation and, once complete, MUST navigate away from the detail screen of a product that no longer exists.

#### Scenario: Pause offered for an active product

- **WHEN** an active product's detail screen is open
- **THEN** a pause action is offered and a resume action is not

#### Scenario: Resume offered for a paused product

- **WHEN** a paused product's detail screen is open
- **THEN** a resume action is offered and a pause action is not

#### Scenario: Deletion navigates away

- **WHEN** the user deletes the product from its detail screen and confirms
- **THEN** the product is removed and the user is taken to the product list

#### Scenario: Status change is reflected immediately

- **WHEN** the user pauses the product
- **THEN** the status badge and the paused banner update without a manual reload
