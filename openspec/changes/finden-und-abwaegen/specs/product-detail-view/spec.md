## ADDED Requirements

### Requirement: Offers are grouped by model and ordered by worth

The system SHALL show the offers that fit now, one entry for every model with everybody who sells it, the best one first in the sense the user has set.

Ten titles of the same model are one decision and not ten. The model is what the title names, by its type code or as the assistant reads it. A title that names none belongs to the product whose page lists the offer, if one was opened. Otherwise the offer MUST stand alone: a wrong group compares what is not comparable. A product that is one model has no groups, its offers are the list.

A type code counts in one piece and in several, and with every letter that belongs to it. What many models carry is none: a standard, a connection, a size, the voltage of a battery, the memory of a computer. Where a title names two codes, both count: a set names what comes along as well, and two sets with the same monitor are not one. A wrong pair shows one model at the price of another, a missed one is only listed twice.

Each offer MUST show its seller, its price with the unit, whether shipping is included, its condition where it is used, what is known about a private seller, and a link. A model shows its stars and what speaks for or against it.

The list can be narrowed to new or used. Where the offers are of several variants the description names, or else of several brands, it can be narrowed to one of them, and each MUST say what it costs at least. These choices stand in the address, and one that is not on the page MUST count as not made.

An offer at less than half of what such a one usually costs MUST say so, with the usual price. It may be a bargain, and it is where the wrong thing is found most often.

#### Scenario: One model under several names

- **WHEN** three shops sell the same model under three titles that all carry its type code
- **THEN** they stand together as one entry, with the best of them on top

#### Scenario: A type code in pieces

- **WHEN** one title says „DHP484RTJ“ and another „DHP 484 RTJ“
- **THEN** both belong to the same model

#### Scenario: What two models have in common

- **WHEN** one title says „GSR 18V-55“ and another „GSB 18V-55“, or both name nothing but „EN14604“
- **THEN** they stand apart

#### Scenario: One product page, no model in the titles

- **WHEN** the page of the best find lists five shops, and only one of their titles names the model
- **THEN** all of them stand together under that name, on the next day as well

#### Scenario: Nothing to recognise

- **WHEN** a title names no type code, the assistant has not read it and no opened page lists it
- **THEN** the offer stands by itself

#### Scenario: Only used ones

- **WHEN** the user picks „Gebraucht“
- **THEN** only used offers are listed, and a reload shows the same

#### Scenario: One of several variants

- **WHEN** „5060“ and „5060 Ti“ both come into question and the user picks „5060 Ti“
- **THEN** only offers of that one are listed and counted, the other is still offered with its lowest price, and picking the same again shows all of them

#### Scenario: Brands instead of variants

- **WHEN** the description names no variant with a number and the offers are of three brands
- **THEN** the user can pick one of the three brands

#### Scenario: Strikingly cheap

- **WHEN** an offer costs 480 € and such a one usually costs 1.900 €
- **THEN** it is listed with the remark that it is strikingly cheap, and with what is usual

#### Scenario: No offers that fit

- **WHEN** the last search found nothing that fits
- **THEN** the list says so

#### Scenario: Not searched yet

- **WHEN** a product has never been searched
- **THEN** the list says that it fills with the next search, and does not claim that nothing fits

#### Scenario: What many models have in common

- **WHEN** titles without a designation name a kind of memory, a system, a processor or a maker with a digit in its name, such as „GDDR6“, „16GB/512GB“, „WIN11“ or „INNO3D“
- **THEN** the offers are not put together for it

### Requirement: The target stands beside what is usual

The system SHALL say, beside the target of a product that is one model, what it usually costs, as soon as enough offers are known to tell.

A target far below the market is never reached, and a product that stays silent for months looks like one nobody is watching. For a kind of product there is no such amount: each has a price of its own, and every variant says what it costs at least.

#### Scenario: A target far below the market

- **WHEN** a model with a target of 500 € is usually offered for 1.900 €
- **THEN** both amounts stand together

#### Scenario: Too little is known

- **WHEN** fewer than five offers of a model are known
- **THEN** nothing is said about what is usual

### Requirement: What was sorted out is shown with its reason and a way back

The system SHALL list what was found and does not count, grouped by the reason, with an action beside each offer that takes it in.

A rule that catches too much shows itself nowhere else. What the rules or the assistant turned away can be taken in by the user. What the user excluded can be left to the rules again. An offer whose amount is no price, such as a monthly rate, cannot be taken in, and no action is offered for it.

#### Scenario: A rule that catches too much

- **WHEN** twelve offers were rejected for one excluded word
- **THEN** they stand together under that reason, and any of them can be taken in

#### Scenario: Taken in

- **WHEN** the user takes in an offer a rule has rejected
- **THEN** it counts at once and in later runs, for as long as nothing new is held against it

#### Scenario: No price to compare

- **WHEN** an offer was rejected because its amount is a monthly rate
- **THEN** it is listed without an action

### Requirement: Advertisements stand apart

The system SHALL list advertisements apart from the offers, with what they ask, title, place, day and link, the cheapest first, and MUST say where the price is not known.

Their prices take no part in the figures, the chart or the order of the offers. Where the cheapest one is cheaper than every shop, it MUST be shown beside the recommendation, with the note that it may be sold. One whose title leaves something open is not.

Below them the screen offers the searches the user can open themselves, filled in.

#### Scenario: Advertisements were found

- **WHEN** a search found advertisements, some with a price
- **THEN** the cheapest comes first, and those without a price come last and say so

#### Scenario: Cheaper than any shop

- **WHEN** the cheapest shop asks 250 € and an advertisement 150 €
- **THEN** the advertisement is named beside the recommendation, and the best price stays 250 €

#### Scenario: None was found

- **WHEN** no advertisement is known
- **THEN** the links to look further are still offered

### Requirement: Tests and opinions are fetched on request

The system SHALL offer, for every model, to fetch stars, opinions, tests and shops with shipping, and MUST say beforehand how many searches that takes.

It is asked for once, before buying, and not with every run.

#### Scenario: Fetched for a model

- **WHEN** the user asks for it
- **THEN** the page shows that it is under way and then what was found, each piece with its source and the time it was fetched

#### Scenario: Nothing was found

- **WHEN** the search brings nothing about the model
- **THEN** the page says so

### Requirement: The measurements behind the figures can be corrected

The system SHALL list the measurements the figures rest on, apart from what can be bought now, and MUST offer to withdraw one or to exclude its offer.

The list holds what the latest run measured, the newest measurement of each earlier offer, every one a displayed figure rests on, and everything the user withdrew. A lowest price from last month stays the lowest price, and if it was misread, this is where somebody can say so. A row whose measurement a figure shows MUST name that figure.

Of each action the row MUST say what it changes and what the next run will do. What was withdrawn stays listed and marked, without a price, with the way back beside it. A measurement a rule has ruled out is not listed here: it stands among the sorted-out offers, with the rule.

#### Scenario: The lowest price can be traced

- **WHEN** the lowest recorded price was measured months ago
- **THEN** its row is listed and names the figure it stands for

#### Scenario: The two reach differently far

- **WHEN** the correction is opened on a row
- **THEN** it says that a withdrawn measurement is taken again by the next run and an excluded offer is not

#### Scenario: A withdrawn measurement stays listed

- **WHEN** a measurement has been withdrawn
- **THEN** its row remains, marked and without a price, with the action to count it again

#### Scenario: A quantity nobody could tell

- **WHEN** a measurement from an earlier version has no unit
- **THEN** the row names the actual cause and shows no comparable price

### Requirement: The specification is edited on a page of its own

The system SHALL offer editing on a page of its own that is filled in with what is stored, and MUST link to it from the displayed specification.

The form covers everything a product consists of, which is more than fits beside the offers. A control is either absent or it works: the product's type is shown as fixed, because changing it would make the price history the answer to another question.

#### Scenario: Reachable from the specification

- **WHEN** a product is opened
- **THEN** its specification links to the page on which it is edited

#### Scenario: What is stored is the starting point

- **WHEN** that page is opened
- **THEN** every field holds what is stored

#### Scenario: The type is fixed

- **WHEN** an existing product is edited
- **THEN** its type is shown and cannot be changed

#### Scenario: A refused edit says which field

- **WHEN** an edit is refused
- **THEN** the message names the field, the field is marked and focused, and what was typed is still there

## MODIFIED Requirements

### Requirement: Specification display

The system SHALL show the product's stored specification in readable form: its category, its required and optional attributes, brands, desired quantity, condition, target and the basis that target uses, what the recommendation goes by, **its sources, its search queries and its match rules**.

The displayed specification MUST come from the stored specification, so what the user sees is what matching actually uses. What no rule checks MUST be marked as such, in words that say what it does instead: a description and optional attributes are read by the assistant alone, and brands without a demanded brand match count for the recommendation.

The definition chat MUST show a specification in the same words. The panel there is what the user agrees to, this screen is what they agreed to; worded separately the two drift apart, and a constraint then goes into effect that was never on the screen where it was approved.

Every match rule MUST appear, a learned one included. A constraint that appears nowhere is one the user cannot notice, review or withdraw: it shows itself only as offers that stop appearing.

#### Scenario: Category specification displayed

- **WHEN** a category product is opened
- **THEN** its attributes, brands, quantity, condition and target basis are shown

#### Scenario: Concrete specification displayed

- **WHEN** a concrete product is opened
- **THEN** its type, condition and target are shown without empty category-only fields

#### Scenario: Specification reflects storage

- **WHEN** the stored specification contains a required attribute
- **THEN** that attribute appears in the displayed specification

#### Scenario: Optional attributes remain visible and honest

- **WHEN** the stored specification contains one or more optional attributes
- **THEN** every optional key and value appears in the ordinary read view, marked as read by the assistant alone

#### Scenario: Brands that turn nothing away say so

- **WHEN** a specification names brands without demanding a brand match
- **THEN** the brands are shown as counting for the recommendation

#### Scenario: The condition is stated before it is agreed to

- **WHEN** the definition chat proposes a specification whose condition is `new`
- **THEN** its panel says so, in the words the detail screen uses

#### Scenario: No empty optional group

- **WHEN** the stored specification contains no optional attribute
- **THEN** the read view does not render an empty descriptive-attributes group

#### Scenario: Search queries visible

- **WHEN** a product is opened
- **THEN** the queries its runs search for are shown, and which sources are asked

#### Scenario: Learned match rules visible

- **WHEN** a review answer has added a match rule to the specification
- **THEN** that rule appears in the displayed specification

## REMOVED Requirements

### Requirement: Current offers list

**Reason**: One list held what can be bought and what was measured, title by title. Both questions have a place of their own now.
**Migration**: „Offers are grouped by model and ordered by worth“ and „The measurements behind the figures can be corrected“ take its place.

### Requirement: The specification is edited where it is displayed

**Reason**: The form has grown from seven fields to everything a product consists of.
**Migration**: The editor is at `/produkte/<id>/bearbeiten`. The old address opens the product.
