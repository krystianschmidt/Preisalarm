## ADDED Requirements

### Requirement: Further sources are asked where the user wants them

The system SHALL be able to search eBay, advertisements on Kleinanzeigen, and the shops behind the product page of the best find, each switched on per product and each costing one search per run.

All of them MUST be off until the user switches them on, because each one multiplies what a product costs. The screen MUST state the searches a run will take before the choice is saved.

What a source says about condition, seller and shipping MUST be kept with the offer. What it does not say MUST stay absent.

#### Scenario: Nothing switched on

- **WHEN** a product existed before the sources did
- **THEN** it is searched as before and costs what it did

#### Scenario: eBay itself is the better witness

- **WHEN** Google and eBay return the same eBay offer
- **THEN** it is kept once, as eBay describes it

#### Scenario: Shipping from the product page

- **WHEN** the product page names a shop whose offer was found already
- **THEN** the offer gains its shipping cost and the address of the shop's own page

### Requirement: An advertisement is never given a price

The system SHALL list an advertisement found through the search engine with its title, place, day and address, and MUST NOT read a price for it from the excerpt.

The amounts in such an excerpt belong to the other advertisements on the same page. In every case that was measured they were wrong.

#### Scenario: An excerpt full of amounts

- **WHEN** the excerpt of an advertisement contains amounts
- **THEN** the advertisement carries no price and takes part in no comparison

### Requirement: Kleinanzeigen is never requested by the program

The system SHALL find advertisements through the search engine only, and MUST offer the site's own search as a link the user opens.

The site's terms forbid automated access, and it offers no interface.

#### Scenario: Looking further

- **WHEN** the user wants to look at Kleinanzeigen directly
- **THEN** a link with the search filled in is offered, and the program itself makes no request to the site
