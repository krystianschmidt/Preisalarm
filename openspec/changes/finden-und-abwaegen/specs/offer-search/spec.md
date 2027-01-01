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

### Requirement: A search says what it may cost at most

The system SHALL state beside every button that starts a search how many searches it takes in any case and, where pages may be opened besides, how many it takes at most.

How many pages have to be opened shows only once the offers are there. A single number would be wrong in one direction or the other.

#### Scenario: Pages may be opened

- **WHEN** a product takes five searches and up to ten pages may be opened
- **THEN** the button says „5 bis 15 Suchen“

#### Scenario: No page may be opened

- **WHEN** opening pages is switched off, or no search is left for it
- **THEN** the button says „5 Suchen“

### Requirement: An advertisement is given no price but its own

The system SHALL read from the search engine's preview of an advertisement its title, place, day and address, and what it asks: the amount, whether that is negotiable, and whether it has to be fetched.

Most amounts in such a preview belong to other advertisements on the same page. An amount MUST count only where the advertisement's own title, as its address spells it, stands directly in front of it. It MUST NOT count where the preview was cut in between, or where a day stands in front of the title: that is how the others of the same name are shown. An amount of one euro stands for „make an offer“ and is none.

An advertisement whose preview does not say what it asks MUST be listed without a price, or with the one it last named.

#### Scenario: Its own title and amount

- **WHEN** the preview says „Kinderfahrrad 16 Zoll blau. 80 € VB. Nur Abholung. 10115 Mitte.“ and the address spells the same title
- **THEN** the advertisement asks 80 €, is negotiable and has to be fetched in 10115 Mitte

#### Scenario: Somebody else's amount

- **WHEN** the only amount in the preview stands behind another title
- **THEN** the advertisement carries no price

#### Scenario: The next day's preview is silent

- **WHEN** a preview named 80 € yesterday and names nothing today
- **THEN** the advertisement is still listed with 80 €

### Requirement: Kleinanzeigen is never requested by the program

The system SHALL find advertisements through the search engine only, and MUST offer the site's own search as a link the user opens.

The site's terms forbid automated access, and it offers no interface.

#### Scenario: Looking further

- **WHEN** the user wants to look at Kleinanzeigen directly
- **THEN** a link with the search filled in is offered, and the program itself makes no request to the site
