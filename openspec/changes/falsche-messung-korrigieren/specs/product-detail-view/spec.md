## MODIFIED Requirements

### Requirement: Current offers list

The system SHALL list the offers behind a product's figures, showing per offer: merchant, the offer title as published, its price, the unit that price covers, its state, when it was measured, and a link to the merchant.

**What can be bought now and what was measured earlier are two lists.** The first holds what the latest measurement found, the cheapest first. An offer from last month standing among today's presents a price nobody can pay any more. The second holds earlier measurements that something still depends on: the newest of each offer, every one a displayed figure rests on, and every withdrawn one. A lowest price from last month stays the lowest price, and if it was misread, this is where somebody can say so.

A row whose measurement a figure shows MUST name that figure, so the number above can be traced to the offer it came from.

An offer whose price unit is unresolved MUST be marked as not comparable and MUST NOT be presented as a comparable price. The stated reason MUST be the actual cause for that offer — markers that contradicted each other, a marker that was absent, a count outside the plausible range, or a missing price. A fixed reason applied to every unresolved offer is a defect: the review queue exists so a user can answer a specific question, and a wrong question wastes the answer.

A missing record of a decision MUST NOT be presented as an open review. An offer without an address never has one, and an edit of the specification clears them all; neither puts a question in the queue.

**This list is where a wrong measurement is seen, so it is where it MUST be correctable.** The rows are built from price points, so a measurement the filter accepted wrongly appears here as an ordinary offer — visibly wrong, and until now with nothing to do about it but delete the product and lose the history that was right.

Beside that correction the row MUST offer to exclude the whole offer, and MUST say of each what the next run will do. An offer the filter takes for the product today it takes for the product tomorrow, and a reader who knows only the first action repeats it every day.

A measurement that has been disregarded MUST remain listed and MUST be marked as such, with the action to reinstate it on the row. Removing it from the list would make a correction look like a deletion, and would put the reversal out of reach of whoever notices the chart has changed.

A disregarded measurement MUST NOT be presented as a comparable price, for the same reason an unresolved one is not: it is not part of what the product costs.

#### Scenario: Verified offer listed

- **WHEN** an accepted offer is listed
- **THEN** it shows the merchant, published title, price, unit, and a link to the shop

#### Scenario: An offer the latest run did not find

- **WHEN** an offer was measured last week and the latest measurement found only others
- **THEN** it is listed among the earlier ones and not among the current offers

#### Scenario: The lowest price can be traced

- **WHEN** the lowest recorded price was measured months ago
- **THEN** its row is still listed among the earlier measurements and names the figure it stands for

#### Scenario: No decision on record is no open question

- **WHEN** an accepted offer has no recorded decision because the specification was edited since
- **THEN** its row does not claim that a review is needed

#### Scenario: Offer needing review

- **WHEN** an offer with an unresolved unit is listed
- **THEN** it is marked as not comparable and shows no comparable price or delta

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

#### Scenario: A measurement can be corrected where it is seen

- **WHEN** a listed offer's measurement is wrong
- **THEN** the row offers the action to disregard that measurement

#### Scenario: The two reach differently far

- **WHEN** the correction is opened on a row
- **THEN** it says that a withdrawn measurement is taken again by the next run and an excluded offer is not

#### Scenario: A disregarded measurement stays listed

- **WHEN** a measurement has been disregarded
- **THEN** its row remains, marked as disregarded, carrying the action to reinstate it

#### Scenario: A disregarded measurement is not a comparable price

- **WHEN** a disregarded measurement is listed
- **THEN** it is not shown as a price the product currently has

### Requirement: Product header and key figures

The system SHALL present, for a single product, its title, type, status, and a row of key figures: best current price, target, distance to target, lowest price ever recorded, and the number of distinct merchants observed.

The best current price is the cheapest comparable offer of the latest run that recorded one. A run writes all its offers under one moment; the last of them in the order they were written is an arbitrary one. The figure MUST carry the date it was measured, because runs that find nothing leave it standing.

Figures that cannot be computed from stored data MUST be shown as unknown rather than as zero.

**An absent figure MUST say why it is absent**, wherever its absence has more than one cause. A product tracked without a price target and a product that has simply never been measured are different situations calling for different responses — one is a decision already made, the other is waiting. Showing both as the same placeholder tells the reader neither, and the placeholder reads as missing information in the case where nothing is missing at all.

The reason MUST be supplied by whatever prepares the figure, not inferred where it is drawn. What is available at the point of rendering is an absent value; why it is absent is known only where it was computed.

**"Never measured" is itself more than one cause, and the distinction is the sharpest one on this screen.** A product that has not been searched yet is waiting. A product that has been searched repeatedly, returned offers, and had every one of them rejected is not waiting for anything: it will produce nothing until it is changed, while continuing to spend search quota. Both used to read "noch nicht gemessen". The screen MUST tell them apart, and MUST further distinguish a product whose searches returned no offers at all — where the search queries are the thing to look at — from one whose offers were returned and rejected, where the constraints are.

Where offers were rejected, the screen MUST state which rules rejected them and how often, because that is the difference between knowing a product is unproductive and knowing what to change. It MUST NOT state a cause: whether a specification is too narrow or nobody is selling the product this month is not something the records establish, and the screen offers the editor without claiming what is wrong.

**An offer awaiting an answer outranks every one of these**, and it is the one such state that MUST NOT wait for the run records to establish it. A question in the review queue exists only because a run saw the offer, so it is its own evidence — and a product whose questions were recorded before the run records existed would otherwise be reported as never searched while the question from that very search sits unanswered. For the same reason this state carries no count of runs: it is not drawn from them.

**A product whose every measurement was disregarded is none of those.** It was searched, offers came back, they matched, and the readings were withdrawn — so it must not read as never searched, as finding nothing, or as matching nothing. It is its own state, and it is the only one the user themselves produced.

Any such figure MUST carry how many recorded runs it was drawn from and the date those records begin, because they begin at an arbitrary point and are absent for every run before that.

Every figure on this screen MUST be computed from price history with disregarded measurements excluded, so the row cannot disagree with the chart or the list beneath it.

#### Scenario: Key figures for a product with history

- **WHEN** a product with recorded price points is opened
- **THEN** the best current price, the lowest recorded price, and the merchant count are computed from those points

#### Scenario: Several offers in one run

- **WHEN** the latest run recorded 498 €, 459 € and 512 €
- **THEN** the best current price is 459 €

#### Scenario: The best price states its age

- **WHEN** the latest runs recorded nothing and the best price is ten days old
- **THEN** the figure is shown with the date it was measured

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

#### Scenario: Every measurement withdrawn is its own state

- **WHEN** a product's only measurements have all been disregarded
- **THEN** the screen says the measurements were withdrawn, not that the product was never searched or matched nothing

#### Scenario: The figures exclude what was withdrawn

- **WHEN** a measurement is disregarded
- **THEN** the best price, the lowest price and the merchant count are recomputed without it

### Requirement: Price history chart

The system SHALL plot a product's recorded price points over time, with the target drawn as a horizontal reference line so the distance between them is readable at a glance.

The chart MUST plot stored history, never generated or placeholder data. Points MUST be plotted on the same basis the target uses, so the line and the target line are directly comparable.

One run is one point, at the price of its cheapest comparable offer. Plotted offer by offer, a run that found five merchants draws a zigzag between them and no course at all.

Points MUST be spaced by time and not by count; otherwise a gap of two months looks like one of a day. The target line MUST stay in view when no price has come near it, because the distance to it is what the chart is for. Every amount the chart states about a point MUST carry its unit and the product's currency.

Disregarded measurements MUST NOT be plotted, and the chart's "is there enough history" test MUST count only the measurements it plots. A single withdrawn extreme rescales the axis and flattens every real movement into a line at one edge — the most visible reason this correction exists — and a chart that excluded a point while still counting it toward having enough history would claim a trend it did not draw.

#### Scenario: History plotted against the target line

- **WHEN** a product with prices from seven runs and a target is opened
- **THEN** the chart shows seven points over time and a reference line at the target

#### Scenario: A run with several offers is one point

- **WHEN** one run recorded five offers
- **THEN** the chart shows one point for it, at the cheapest comparable price

#### Scenario: Target far below every price

- **WHEN** every recorded price is above 900 € and the target is 480 €
- **THEN** the target line is still visible

#### Scenario: Product without a target

- **WHEN** a product carries no threshold
- **THEN** the chart plots the history without a target line

#### Scenario: Too little history to plot

- **WHEN** a product has prices from fewer than two runs
- **THEN** the chart area explains that history is still being collected rather than rendering an empty plot

#### Scenario: Chart basis matches the target basis

- **WHEN** a product has a total-scope target and offers covering four items
- **THEN** the plotted values and the target line are on the same basis and can be compared directly

#### Scenario: A withdrawn measurement leaves the plot

- **WHEN** a plotted measurement is disregarded
- **THEN** it is no longer plotted and the axis is recomputed without it

#### Scenario: A withdrawn measurement does not prop up the history test

- **WHEN** a product has two measurements and one is disregarded
- **THEN** the chart states that history is still being collected rather than drawing a line through one point
