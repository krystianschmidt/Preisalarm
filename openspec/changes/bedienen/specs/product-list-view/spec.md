## ADDED Requirements

### Requirement: The start page says what is new

The system SHALL state on the start page what the last searches have changed, one entry per product: a price that moved, offers that were not there before, and new classified ads.

It is measured against how things stood a day ago, or after the search before the last one where that is longer ago: a product searched once a week has news once a week. Where nothing older is known there is nothing to compare with, and nothing is said. Moves under one percent are none, and neither is anything older than eight days.

An offer MUST only count where it fits and lies within the target, if there is one. New ads are stated with the lowest price among them, where one names it. A lower price MUST be stated with the price before, and as the lowest so far where it is. Good news comes first, a price that has risen last. Only products that are being watched have news. Where there is none, the page MUST say so.

#### Scenario: Price fell

- **WHEN** the cheapest offer cost 300 € yesterday and costs 280 € today
- **THEN** the entry says that it is cheaper, what it cost before and what it costs now

#### Scenario: Lower than ever

- **WHEN** no earlier measurement was as low as today's
- **THEN** the entry says so

#### Scenario: New offers within the target

- **WHEN** the last run found two offers within the target that were not there before, and five above it
- **THEN** the entry says that there are two

#### Scenario: Searched once so far

- **WHEN** a product was searched for the first time an hour ago
- **THEN** it has no entry, because everything about it is new

#### Scenario: Searched once a week

- **WHEN** a product searched weekly was searched this morning
- **THEN** its entry compares with the search a week ago

#### Scenario: Nothing new

- **WHEN** no product has changed
- **THEN** the page says that there is nothing new

### Requirement: The start page asks only for what the user can do

The system SHALL list on the start page the products that do not get on without the user: those with open questions, and those whose offers cannot be attributed yet. Each entry MUST name its reason and lead to where it is settled.

A product with both reasons MUST appear once for each, because they are two things to do. A price that has risen is no reason to appear: nobody can do anything about it, and it stands among the news. Where nothing waits for the user, the list MUST be absent rather than say that it is empty.

The failure mode of this list is silence. A product that should have been on it and was not produces no error and appears nowhere — so every reason that can put a product there MUST be exercised.

#### Scenario: Open question

- **WHEN** a product has an open question
- **THEN** it is listed with that reason, and the entry leads to this product's questions

#### Scenario: Offers that cannot be attributed

- **WHEN** a product has price history but no offer whose unit could be resolved
- **THEN** it is listed with that reason, and the entry leads to the product

#### Scenario: Two reasons

- **WHEN** one product has both an open question and offers that cannot be attributed
- **THEN** it is listed once for each

#### Scenario: Risen price

- **WHEN** the latest run found a product dearer than the one before
- **THEN** it is not on this list, and the news say so

#### Scenario: Nothing to do

- **WHEN** no question is open and every offer could be attributed
- **THEN** the list is not shown

### Requirement: A standstill stands on the start page

The system SHALL say on the start page why the planned searches bring nothing, for as long as that is so, in the same words as the message about it.

#### Scenario: Key refused

- **WHEN** the provider refused the key in the last planned run
- **THEN** the start page says that nothing is searched and what has to be put right

#### Scenario: All is well

- **WHEN** the last search was answered
- **THEN** no such notice is shown

### Requirement: A bought product is out of the way

The system SHALL keep a product that was bought out of every figure and list of the start page, and MUST list it last in the product list, whatever that is ordered by.

There it MUST read as bought, with what was paid instead of what the market asks now, and with the day. Where nothing was noted, it says that. It can be filtered for like any other status, and is never counted as having reached its target.

#### Scenario: Start page

- **WHEN** one of three products was bought
- **THEN** the figures of the start page are drawn from two, and it is neither among the watched nor among the reached ones

#### Scenario: Product list

- **WHEN** the list is ordered by name and the first name belongs to a bought product
- **THEN** it stands last, with the paid price and the day it was bought

#### Scenario: Filter

- **WHEN** the filter for bought products is chosen
- **THEN** only they are listed

#### Scenario: Everything is bought

- **WHEN** the only product was bought
- **THEN** the start page says that nothing is being watched, and not that there are no products yet

### Requirement: A product says how often it is searched

The system SHALL say on the start page and in the product list, beside the state of every product, how often it is searched, as it is set at that moment: several times a day, daily, every two days, weekly or only on request. Where the start page counts the active products, it MUST say how many of them are searched how often.

„Aktiv“ says nothing about it. A product searched only on request has a price and can have reached its target, but nothing is found out about it, and no message is sent, until somebody starts a search. Who does not read that waits for a message that never comes, and with a weekly one for a week.

For a product that takes part in every planned search, what that comes to MUST be read from the times that are set. Where they are set as a pattern that cannot be counted in times a day, it says that it is part of every search.

A product that is paused or bought MUST NOT carry a rhythm. Nothing searches it, and its state says so.

#### Scenario: Searched on request only

- **WHEN** a product that reached its target is searched only on request
- **THEN** the start page and the product list say both

#### Scenario: Part of every search

- **WHEN** a product takes part in every planned search, and two times are set
- **THEN** it reads as searched twice a day, and once a day as soon as one of the times is taken out

#### Scenario: Counted on the start page

- **WHEN** four of five active products are searched only on request and one daily
- **THEN** the number of active products is five, and beside it stand both numbers, the larger one first

#### Scenario: All alike

- **WHEN** every active product is searched daily and none is paused
- **THEN** the rhythm stands beside the number once, without a number of its own

#### Scenario: Paused

- **WHEN** a product searched weekly is paused
- **THEN** it reads as paused and nothing else

## REMOVED Requirements

### Requirement: Attention list

**Reason**: It mixed what the user has to do with what has happened. A risen price asks for nothing.
**Migration**: „The start page asks only for what the user can do“ keeps the questions and the offers that cannot be attributed. A risen price stands in „The start page says what is new“.
