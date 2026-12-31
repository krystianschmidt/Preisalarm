## MODIFIED Requirements

### Requirement: Specification display

The system SHALL show the product's stored specification in readable form: its category, its required and optional attributes, allowed brands, desired quantity, condition, target and the basis that target uses, **its search queries and its match rules**.

The displayed specification MUST come from the stored specification, so what the user sees is what matching actually uses. What is stored but not enforced MUST be visually distinguished from what is, and MUST state that it is descriptive and not checked. This concerns optional attributes, and allowed brands as long as no brand match is demanded.

The definition chat MUST show a specification in the same words. The panel there is what the user agrees to, this screen is what they agreed to; worded separately the two drift apart, and a constraint then goes into effect that was never on the screen where it was approved.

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

#### Scenario: Brands that turn nothing away say so

- **WHEN** a specification names allowed brands without demanding a brand match
- **THEN** the brands are shown as descriptive and not checked

#### Scenario: The condition is stated before it is agreed to

- **WHEN** the definition chat proposes a specification whose condition is `new`
- **THEN** its panel says so, in the words the detail screen uses

#### Scenario: No empty optional group

- **WHEN** the stored specification contains no optional attribute
- **THEN** the read view does not render an empty descriptive-attributes group

#### Scenario: Search queries visible

- **WHEN** a product is opened
- **THEN** the queries its runs search for are shown

#### Scenario: Learned match rules visible

- **WHEN** a review answer has added a match rule to the specification
- **THEN** that rule appears in the displayed specification

### Requirement: Alert configuration display

The system SHALL show how alerting is configured for the product: the threshold, the basis it applies to, the delivery channel, and whether alerting is enabled.

The threshold amount, the basis it applies to, and whether alerting is enabled MUST be editable. Any control that is present MUST actually take effect — a control that appears editable and silently discards changes is a defect, and so is a value the user can see is wrong but cannot correct.

The form MUST show the currency the amount is in, which is the one the product is tracked in. For a product of a single item the two bases mean the same, so no choice between them is offered. After the target was removed or changed elsewhere, the form MUST show what is stored now and not the previous amount, which would otherwise stand ready to be saved again.

Where the product can notify at all — a target is set, alerting is enabled, tracking is not paused — the screen MUST say that a reached target is announced once until the price has risen above it again. Otherwise the silence after the first notification cannot be told from a fault.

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

#### Scenario: Target in the product's currency

- **WHEN** the target of a product tracked in CHF is edited
- **THEN** the form shows CHF beside the amount
- **AND** the stored target is still in CHF afterwards

#### Scenario: Removed target leaves an empty field

- **WHEN** the user removes the target
- **THEN** the amount field is empty

#### Scenario: The once-only rule is stated

- **WHEN** a product with a target and alerting enabled is opened
- **THEN** the screen says that the target is announced once until the price has risen above it again

#### Scenario: Alerting switched off

- **WHEN** the user disables alerting
- **THEN** the product continues to be tracked and the screen shows alerting as inactive
- **AND** it makes no statement about how often it notifies

#### Scenario: Invalid input does not reach storage

- **WHEN** the user submits an invalid threshold amount
- **THEN** an error naming the field is shown and the stored configuration is unchanged

### Requirement: Product actions on the detail screen

The system SHALL offer, on a product's detail screen, the actions that change the product itself: pausing or resuming tracking, and deleting the product.

The available action MUST reflect current state — a paused product offers resuming, an active one offers pausing. Deletion MUST require confirmation and, once complete, MUST navigate away from the detail screen of a product that no longer exists and MUST be confirmed on the screen it leads to.

#### Scenario: Pause offered for an active product

- **WHEN** an active product's detail screen is open
- **THEN** a pause action is offered and a resume action is not

#### Scenario: Resume offered for a paused product

- **WHEN** a paused product's detail screen is open
- **THEN** a resume action is offered and a pause action is not

#### Scenario: Deletion navigates away

- **WHEN** the user deletes the product from its detail screen and confirms
- **THEN** the product is removed and the user is taken to the product list
- **AND** a notice there names the product that was deleted

#### Scenario: Status change is reflected immediately

- **WHEN** the user pauses the product
- **THEN** the status badge and the paused banner update without a manual reload

### Requirement: Unknown product handled

The system SHALL respond to a request for a product that does not exist with a clear not-found state rather than an unhandled error.

An identifier MUST be taken as given or not at all. Reading the leading digits of `7abc` as the seventh product shows somebody a different product than the address names, and the next action may be to delete it.

#### Scenario: Detail requested for a missing product

- **WHEN** a product identifier that does not exist is requested
- **THEN** a not-found state is shown with a way back to the product list

#### Scenario: Identifier with something behind it

- **WHEN** the address `/produkte/7abc` is requested and product 7 exists
- **THEN** the not-found state is shown
