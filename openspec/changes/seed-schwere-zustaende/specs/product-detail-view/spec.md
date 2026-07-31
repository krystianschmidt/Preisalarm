## MODIFIED Requirements

### Requirement: Product header and key figures

The system SHALL present, for a single product, its title, type, status, and a row of key figures: best current price, target, distance to target, lowest price ever recorded, and the number of distinct merchants observed.

Figures that cannot be computed from stored data MUST be shown as unknown rather than as zero.

**An absent figure MUST say why it is absent**, wherever its absence has more than one cause. A product tracked without a price target and a product that has simply never been measured are different situations calling for different responses — one is a decision already made, the other is waiting. Showing both as the same placeholder tells the reader neither, and the placeholder reads as missing information in the case where nothing is missing at all.

The reason MUST be supplied by whatever prepares the figure, not inferred where it is drawn. What is available at the point of rendering is an absent value; why it is absent is known only where it was computed.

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
