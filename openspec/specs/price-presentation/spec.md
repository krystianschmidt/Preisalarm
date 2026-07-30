# price-presentation

## Purpose

Turning stored values into what the user reads. Covers currency formatting, the per-unit versus per-set unit label that must appear wherever a category price is shown, delta calculation against the target, and how an unresolved price unit is presented.

This is the last place the product's central trap can bite: a number that is correct but unlabelled reads as a bargain when it is not.

## Requirements

### Requirement: Currency formatting at the presentation boundary

The system SHALL convert stored minor units to a formatted German currency string exactly once, at the point of display, so that no raw integer amount can reach a rendered surface.

Amounts MUST be formatted with a comma as decimal separator, two decimal places, and the currency symbol, per German conventions. A raw stored integer MUST NOT appear in any rendered output.

#### Scenario: Stored amount rendered for the user

- **WHEN** a stored amount of 51240 minor units is rendered
- **THEN** the output reads `512,40 €`

#### Scenario: Amount with trailing zeros

- **WHEN** a stored amount of 48000 minor units is rendered
- **THEN** the output reads `480,00 €` rather than `480 €`

#### Scenario: Derived per-unit amount rendered

- **WHEN** a per-unit price of 124.5 is rendered
- **THEN** the output reads `124,50 €`
- **AND** the underlying value retains full precision — rounding happens only in the formatted string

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

### Requirement: Delta against the target

The system SHALL express the relationship between a current price and the product's target as a signed percentage, computed on the same basis the threshold uses.

The comparison MUST use the threshold's scope: a total-scope target is compared against the per-unit price multiplied by the desired quantity, never against a raw offer price. A product without a target MUST NOT display a delta.

#### Scenario: Price above the target

- **WHEN** the current comparison value is 512.40 € and the target is 480.00 €
- **THEN** the delta is reported as a positive percentage of approximately 6.8 %
- **AND** it is presented as a price-increase state

#### Scenario: Price at or below the target

- **WHEN** the current comparison value is 268.99 € and the target is 279.00 €
- **THEN** the delta is reported as approximately −3.6 %
- **AND** the product is presented as having reached its target

#### Scenario: Product without a target

- **WHEN** a product carries no price threshold
- **THEN** no delta and no target-reached state are displayed

### Requirement: Unresolved price unit is shown as unresolved

The system SHALL present an offer whose price unit could not be resolved as pending clarification, and MUST NOT display a per-unit price, a delta, or a target-reached state for it.

Presenting an unresolved offer as though its price were comparable would carry the silent-wrong-answer failure the matching layer exists to prevent all the way to the user.

#### Scenario: Offer with an unknown unit verdict

- **WHEN** an offer whose unit resolution returned unknown is displayed
- **THEN** it is marked as needing review
- **AND** no per-unit price, delta, or target-reached indicator is shown for it

#### Scenario: Product whose only offers are unresolved

- **WHEN** every offer for a product is unresolved
- **THEN** the product shows no current price and is presented as awaiting clarification rather than as having no offers
