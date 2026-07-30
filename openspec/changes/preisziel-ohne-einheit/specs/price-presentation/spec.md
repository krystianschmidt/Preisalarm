## MODIFIED Requirements

### Requirement: Unit label wherever a category price appears

The system SHALL state the unit a price refers to on every surface that displays a price for a product whose desired quantity exceeds one, because the same number means two different things depending on whether it covers one item or the set.

The label MUST distinguish per-item from per-set pricing. A price shown without a unit label for a multi-quantity product is a defect regardless of whether the number is correct.

This holds for a **price target** exactly as for a current price. A target is an amount the reader compares against, and comparing it to a per-item price when it covers a set is the error the label prevents — so the surface where the two appear together is where the label matters most, not least.

A label attached to a **different amount nearby** does not satisfy this. A number in a scanned column or a running sentence is read on its own, and requiring the reader to carry a unit across from the value beside it makes the correct reading depend on the layout being read in one particular order.

The obligation applies wherever the amount is rendered, including where it is drawn from a prepared price value. Where a component exists that renders amount and label together, unwrapping that value to render the amount alone MUST NOT be how a surface is built: the pairing exists precisely so that a call site cannot supply one and omit the other. Where such a component's shape does not suit a surface, a suitable rendering MUST be provided rather than the pairing bypassed.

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
