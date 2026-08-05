## MODIFIED Requirements

### Requirement: Product header and key figures

The system SHALL present, for a single product, its title, type, status, and a row of key figures: best current price, target, distance to target, lowest price ever recorded, and the number of distinct merchants observed.

Figures that cannot be computed from stored data MUST be shown as unknown rather than as zero.

**An absent figure MUST say why it is absent**, wherever its absence has more than one cause. A product tracked without a price target and a product that has simply never been measured are different situations calling for different responses — one is a decision already made, the other is waiting. Showing both as the same placeholder tells the reader neither, and the placeholder reads as missing information in the case where nothing is missing at all.

The reason MUST be supplied by whatever prepares the figure, not inferred where it is drawn. What is available at the point of rendering is an absent value; why it is absent is known only where it was computed.

**"Never measured" is itself more than one cause, and the distinction is the sharpest one on this screen.** A product that has not been searched yet is waiting. A product that has been searched repeatedly, returned offers, and had every one of them rejected is not waiting for anything: it will produce nothing until it is changed, while continuing to spend search quota. Both currently read "noch nicht gemessen". The screen MUST tell them apart, and MUST further distinguish a product whose searches returned no offers at all — where the search queries are the thing to look at — from one whose offers were returned and rejected, where the constraints are.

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
