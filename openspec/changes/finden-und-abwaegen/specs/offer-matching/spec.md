## MODIFIED Requirements

### Requirement: Price plausibility

The system SHALL reject an offer whose price is implausibly low against the specification's threshold, using the comparison basis rather than the raw offer price.

The check MUST use the same basis the threshold uses, so a per-item price is never compared against a per-set target. Its purpose is to discard obviously wrong products, such as a single valve cap listed under a tyre query.

There MUST be no upper bound. An expensive offer is honest about being one, is never the best price and is never announced. With a bound, lowering the target emptied the product's page.

A specification without a threshold MUST NOT be filtered on price at all.

#### Scenario: Implausibly cheap offer

- **WHEN** a specification targets 480 € for a set of four and an offer's comparison value is 12 €
- **THEN** the verdict is `reject`
- **AND** the reason identifies the price rule

#### Scenario: Above target but plausible

- **WHEN** a specification targets 480 € and an offer's comparison value is 512.40 €
- **THEN** the price rule does not reject the offer — exceeding the target is an alerting decision, not a matching one

#### Scenario: Comparison uses the threshold basis

- **WHEN** a specification targets 480 € total for four items and an offer covers one item at 118 €
- **THEN** the price rule evaluates 472 € rather than 118 €

#### Scenario: Specification without a threshold

- **WHEN** a specification carries no threshold
- **THEN** the price rule rejects nothing

#### Scenario: Many times the target

- **WHEN** an offer costs ten times the target
- **THEN** the price rule does not reject it

## ADDED Requirements

### Requirement: User, rules and assistant have a fixed order

The system SHALL decide about an offer by what the user said about it, then by the rules, then by what the assistant has read.

The user's no MUST end the matter, for a single offer as well as for a whole model. A rejection by a rule MUST stand whatever the assistant reads: price, currency, condition and measures are facts. The assistant MAY turn away what the rules let through, and its yes settles whether an offer of a loosely described product is meant. It MUST NOT supply what the title leaves out: a missing size or an unclear quantity stays a question.

#### Scenario: A fact against a reading

- **WHEN** the assistant says that a title fits and the offer is in another currency
- **THEN** the offer is rejected for its currency

#### Scenario: Loosely described, read and found fitting

- **WHEN** nothing in the specification tells products apart and the assistant says that the title fits
- **THEN** the offer matches without a question

#### Scenario: The assistant cannot tell

- **WHEN** the assistant is unsure about a title
- **THEN** the user is asked, in the words the assistant gave

#### Scenario: A size nobody states

- **WHEN** a required size is missing from a title the assistant finds fitting
- **THEN** the user is asked about the size

### Requirement: What only carries the product's name is turned away

The system SHALL reject an offer whose title marks it as broken, as a spare part, as an empty box, or as made for the product.

Such offers are the cheapest hits of nearly every search, so one that slips through is the one that gets announced. A word the product itself is described with MUST NOT count: somebody may be looking for a spare part.

#### Scenario: Made for the product

- **WHEN** a title reads „Hülle für“ followed by the product
- **THEN** the offer is rejected as something else, and the reason names what gave it away

#### Scenario: The spare part is what is wanted

- **WHEN** the product's own title contains the word „Ersatzteil“
- **THEN** that word rejects nothing

### Requirement: A short required word counts in what the product is called

The system SHALL recognise a required word of fewer than four letters where it stands on its own, and where it begins or ends a compound that the product's own title or one of its search queries contains.

Such a word is a part of too many others to be looked for inside them. What the product is called says which of them are meant. What stands behind „mit“, „inkl.“, „und“ or „für“ in that name is a part of the product or its purpose and MUST NOT count.

#### Scenario: Gas, and the grill is called a Gasgrill

- **WHEN** „Gas“ is required, a query reads „Gasgrill 3 Brenner“ and a title contains „Gasgrill“
- **THEN** the word is recognised

#### Scenario: Another compound

- **WHEN** the same product meets a title with „Gasflasche“
- **THEN** the word is not recognised and the offer is rejected for it

### Requirement: A price that holds only with a contract is turned away

The system SHALL reject an offer whose title names a contract or a tariff in any of the usual ways, and an offer of a phone by a shop that sells phones only that way, also where its title leaves that unsaid.

A title that says „ohne Vertrag“ MUST be believed. A network that is named for a lock or because a phone works in it is no tariff. Where the product itself is described as one with a contract, the rule MUST NOT apply, and „ohne Vertrag“ in the description is not such a wish.

#### Scenario: A tariff without the word for it

- **WHEN** a title reads „mit otelo Start“ or „Allnet-Flat“ behind the name of the phone
- **THEN** the offer is rejected, and the reason says that the price holds only with a contract

#### Scenario: The shop leaves it unsaid

- **WHEN** a shop known to sell phones with a contract offers the phone under its bare name
- **THEN** the offer is rejected with a reason that names the shop's habit, and the user can take it back

#### Scenario: The same shop sells headphones

- **WHEN** that shop offers something that is not a phone
- **THEN** the shop alone is no reason to reject it

### Requirement: Another model of the same name is not the one looked for

For a single product, the system SHALL reject an offer whose title puts a word behind the product's name that makers use to name another device by it, such as „Max“, „Plus“, „Lite“ or „FE“, or a letter joined to its number, such as „9a“.

A word the product is itself described with MUST NOT count. A title that names the product at least once without such a word MUST NOT be rejected for it. A full designation such as `WH-1000XM5` names one device, whatever follows it. For a kind of product the rule does not apply.

#### Scenario: The larger one

- **WHEN** „iPhone 16 Pro“ is looked for and a title reads „iPhone 16 Pro Max 256GB“
- **THEN** the offer is rejected as another model, and the reason names that model

#### Scenario: Both are welcome

- **WHEN** one of the search queries of the product names the larger model as well
- **THEN** the rule rejects neither

#### Scenario: Words that only look like it

- **WHEN** the name is followed by „Ultra HD“, „max. 55 Nm“ or „pro Stück“
- **THEN** the offer is not rejected for it

### Requirement: Further limits a specification can set

The system SHALL reject an offer that contains none of several alternative words, that is sold by an excluded merchant, that is rated below a minimum, or that is used and dearer than the limit for used goods.

An offer without a rating MUST NOT be treated as badly rated, and a handful of ratings MUST NOT count as one.

#### Scenario: One of several names

- **WHEN** a specification names „Airfryer“ and „Heißluftfritteuse“ as alternatives and a title contains one of them
- **THEN** the rule is satisfied

#### Scenario: Nobody has rated it

- **WHEN** a minimum of four stars is set and an offer carries no rating
- **THEN** the offer is not rejected for it

#### Scenario: Used and too dear

- **WHEN** used goods may cost 150 € and a used offer costs 180 €
- **THEN** it is rejected, while a new one at 180 € is not

### Requirement: A measured value is checked under any name

The system SHALL check a required attribute whose value is a number with a unit, whatever the attribute is called, by looking for a measure of the same kind in the title.

A title that names another measure of that kind contradicts it. One that names none leaves it open.

#### Scenario: Storage under its own name

- **WHEN** a specification requires „speicher: 256 GB“ and a title says „512GB“
- **THEN** the offer is rejected

#### Scenario: No measure of that kind

- **WHEN** the title names no storage at all
- **THEN** the offer is not rejected for it

### Requirement: An offer without a comparable price is listed

The system SHALL keep an offer that names no price, or several, as found, and MUST NOT ask about its price or enter it into the history.

#### Scenario: An advertisement

- **WHEN** an advertisement passes every rule
- **THEN** it is listed for the user to look at, without a question and without a price point

## REMOVED Requirements

### Requirement: An attribute with no matcher escalates

**Reason**: Numbers with a unit are now checked under any name, and a specification with anything else that cannot be checked is refused before it is stored. What is left are specifications from earlier versions, and for those the assistant's reading may settle the doubt.
**Migration**: None. Without a reading such an offer still becomes a question.
