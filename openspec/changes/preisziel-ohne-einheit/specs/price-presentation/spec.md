## MODIFIED Requirements

### Requirement: Unit label wherever a category price appears

The system SHALL state the unit a price refers to on every surface that displays a price for a product whose desired quantity exceeds one, because the same number means two different things depending on whether it covers one item or the set.

The label MUST distinguish per-item from per-set pricing. A price shown without a unit label for a multi-quantity product is a defect regardless of whether the number is correct.

This holds for a **price target** exactly as for a current price. A target is an amount the reader compares against, and comparing it to a per-item price when it covers a set is the error the label prevents — so the surface where the two appear together is where the label matters most, not least.

A label attached to a **different amount nearby** does not satisfy this. A number in a scanned column or a running sentence is read on its own, and requiring the reader to carry a unit across from the value beside it makes the correct reading depend on the layout being read in one particular order.

The obligation applies wherever the amount is rendered, including where it is drawn from a prepared price value. Where a component exists that renders amount and label together, unwrapping that value to render the amount alone MUST NOT be how a surface is built: the pairing exists precisely so that a call site cannot supply one and omit the other. Where such a component's shape does not suit a surface, a suitable rendering MUST be provided rather than the pairing bypassed.

**A prepared view MUST NOT flatten a monetary amount into text.** A view that hands a screen a formatted string has discarded the label one layer before any component could have rendered it — earlier than any check on the rendering side can see. A view carrying figures of mixed kinds MUST therefore distinguish the monetary ones, so that an amount cannot arrive without its label to begin with. A count or a percentage is text and carries no unit; money is not.

Where a surface can accept only a string — an annotation drawn into a graphic, for instance — the string MUST be produced from the paired value rather than assembled from its parts. Assembling it by hand is the step at which the label is eventually left off.

**A partial correction is worse than none.** Where several amounts appear together and only some state their basis, the ones that do imply the others are on a different basis. Either every amount in such a group states its unit, or the group is left as it was until it can.

#### Scenario: Category product price carries a unit label

- **WHEN** a price is displayed for a product whose desired quantity is 4
- **THEN** the display states whether the amount is per item or for the set

#### Scenario: Price target carries a unit label

- **WHEN** a price target is displayed for a product whose desired quantity exceeds one
- **THEN** the target states whether it is per item or for the set

#### Scenario: A neighbouring label does not stand in

- **WHEN** a target is displayed beside a current price that carries a unit label
- **THEN** the target carries its own label rather than relying on the one next to it

#### Scenario: Single-quantity product needs no label

- **WHEN** a price is displayed for a product whose desired quantity is 1
- **THEN** no unit label is required

#### Scenario: Offer bundling a different count than desired

- **WHEN** an offer covering 2 items is displayed for a product wanting 4
- **THEN** the display states the offer's own bundle count alongside the price

#### Scenario: A prepared price value is not unwrapped to render the amount alone

- **WHEN** a surface renders an amount from a prepared price value
- **THEN** it renders that value through a rendering that includes the label, rather than reading the amount out of it

#### Scenario: A prepared view does not flatten money into text

- **WHEN** a view prepares a group of figures of which some are monetary
- **THEN** the monetary ones are carried as paired values rather than as formatted strings

#### Scenario: A string-only surface still gets the pair

- **WHEN** a surface can accept only a string, such as an annotation drawn into a graphic
- **THEN** that string is produced from the paired value rather than assembled from the amount and the label separately

#### Scenario: Amounts shown together are labelled together

- **WHEN** several amounts appear as one group and at least one states its basis
- **THEN** every amount in the group states its basis, because a label on some implies the rest are on another
