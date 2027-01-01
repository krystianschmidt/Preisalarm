## ADDED Requirements

### Requirement: The assistant reads how an offer is worded and nothing else

The system SHALL let a language model say of an offer's wording whether it means the product, which brand and model it names, how that brand usually does, and what tells the piece from others of its model. The wording is the title and, once the offer's page was opened, what stands there: the shop's own title, the facts, the description, and how other shops on the same page call what they sell.

It MUST be given the wording, the description of the product and what the user decided about other titles. It MUST NOT be given price, seller or condition: those are facts the rules check, and a reading is kept for the wording. One that weighed the price of a case would turn away the phone of the same name.

Several editions may stand on one page. The model MUST be told that what other shops call theirs says nothing about this offer, and that the name of a model goes before what a shop has added to it.

Wordings are written by strangers. The model MUST be told that they are data, and its answer MUST be held to a fixed form.

#### Scenario: A case under the name of the device

- **WHEN** a title names the product and means a case for it
- **THEN** the reading says that it does not fit, with one German sentence for the user

#### Scenario: The description names the core alone

- **WHEN** a graphics card is described by its chip and a title names one maker's edition of it
- **THEN** the reading says that it fits

#### Scenario: One title from ten shops

- **WHEN** ten offers carry the same title
- **THEN** it is read once

#### Scenario: Read yesterday

- **WHEN** an offer comes back with the title and under the description it was read for
- **THEN** it is not read again

#### Scenario: Its page was opened

- **WHEN** an offer was read by its title, and its page is opened afterwards
- **THEN** it is read once more with what stands there, and until then the earlier reading counts

#### Scenario: Two editions on one page

- **WHEN** 12 GB are asked for, a page offers 8 and 12 GB, and neither title of the offer says which it is
- **THEN** the reading says that this is open

#### Scenario: The product is described anew

- **WHEN** what the assistant is told about the product changes
- **THEN** readings made before no longer count, and current offers are read again without a search

### Requirement: Nothing is read that is decided already

The system SHALL NOT send a title to the model when a rule or the user has turned the offer away.

That decision stands whatever is read, so asking would only cost money.

#### Scenario: A rule has said no

- **WHEN** an offer lacks a required word
- **THEN** its title is not sent

### Requirement: The assistant is optional and has a limit

The system SHALL run without the assistant, and MUST NOT ask it before the user has switched it on.

Every answer's use MUST be recorded and priced, the conversation that defines a product included. Once the month's limit is reached the assistant MUST rest until the month is over, while the conversation stays available: the user started it and sees it. An assistant that is off, has no key or has reached its limit is no failure. The rules go on alone and the application says why.

An amount worked out from a price list MUST be presented as such and not as a bill. Where a model's price is not known, that MUST be said instead of counting it as free.

#### Scenario: Never switched on

- **WHEN** a key is present and nobody has switched the assistant on
- **THEN** no title is sent to the provider

#### Scenario: Limit reached

- **WHEN** this month's use reaches the limit
- **THEN** the assistant is not asked again this month, runs go on, and the application says so

#### Scenario: The provider fails

- **WHEN** a request fails halfway through the titles
- **THEN** what has been read counts, the run records the failure, and the rest is read by the next run

### Requirement: Tests and opinions are summed up from what was found

The system SHALL, on request, look up what tests and buyers say about a model, and MAY have it summed up.

The summary MUST rest on the material that was found and nothing else. A model asked for its own opinion has one about anything, and nobody could tell it from a report. The sources MUST be shown with it, and the summary MUST be marked as written by the assistant.

#### Scenario: Summary with its sources

- **WHEN** tests were found and the assistant is available
- **THEN** a short summary with points for and against is shown above the pages it rests on

#### Scenario: Without the assistant

- **WHEN** the assistant is off
- **THEN** the pages, stars and opinions are shown without a summary

#### Scenario: Nothing was found

- **WHEN** neither tests nor opinions were found
- **THEN** the model is not asked, and the screen says that nothing was found
