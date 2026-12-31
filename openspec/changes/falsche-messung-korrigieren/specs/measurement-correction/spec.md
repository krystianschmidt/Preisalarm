## ADDED Requirements

### Requirement: A recorded measurement can be disregarded

The system SHALL let the user mark a recorded price point as disregarded, so that a wrong measurement stops contributing to everything derived from price history.

Almost every price point is written by the deterministic filter without anyone being asked. `accept` is a judgement made from a merchant's title against a plausibility band that has never been calibrated against real data, so a single-item listing read as a set, an accessory that matched every token, or an unmarked refurbished item each becomes a permanent number in the history. Until now the only way to remove a price point was undoing a review answer, which reaches only the offers the filter escalated.

The mark MUST carry when it was made and a reason, and the reason MUST come from a fixed set rather than being free text. A stored string is displayed and kept indefinitely, and prose cannot be grouped — "fourteen measurements disregarded as wrong quantity" is a finding about unit resolution, while fourteen sentences are not.

#### Scenario: A measurement stops counting

- **WHEN** a recorded measurement is disregarded
- **THEN** every figure derived from that product's price history is computed without it

#### Scenario: The mark records when and why

- **WHEN** a measurement is disregarded
- **THEN** the time and a reason from the fixed set are stored with it

#### Scenario: The reason can be grouped

- **WHEN** disregarded measurements are read
- **THEN** their reasons can be counted and compared without interpreting prose

### Requirement: The measurement is marked, never deleted

The system SHALL keep a disregarded price point in storage and MUST NOT delete it.

The record that a measurement was taken is a fact; that it was wrong is a judgement about that fact. Deleting conflates them — and the storage makes the conflation concrete: an alert cannot exist without the measurement it announced, so deleting that measurement destroys the record that a notification was sent. That record sits on a screen whose premise is that entries are immutable and are never rebuilt from today's data.

Price history remains append-only. A mark is not an exception to that: nothing is removed and nothing is overwritten.

#### Scenario: The row survives

- **WHEN** a measurement is disregarded
- **THEN** its record remains in storage

#### Scenario: An alert keeps its subject

- **WHEN** the measurement an alert announced is disregarded
- **THEN** the alert record and everything it stored about the comparison remain

#### Scenario: Nothing is overwritten

- **WHEN** a measurement is disregarded
- **THEN** its price, timestamp, merchant and published title are unchanged

### Requirement: The judgement is reversible from where its effect is visible

The system SHALL allow a disregarded measurement to be counted again, and MUST offer that reversal where the disregarded measurement is shown — not only immediately after the action.

A judgement about a measurement is exactly the kind of thing to be wrong about, and the consequence appears somewhere other than the click: the chart rescales, an extreme moves, a delta changes. Whoever notices that is not looking at a toast any more.

Reversal MUST restore the measurement to every derived figure, leaving the product in the state it would have been in had the mark never been made.

#### Scenario: Reversal restores the figure

- **WHEN** a disregarded measurement is reinstated
- **THEN** every derived figure counts it again

#### Scenario: Reversal is reachable later

- **WHEN** a disregarded measurement is displayed
- **THEN** the action to reinstate it is available there

#### Scenario: A disregarded measurement stays visible

- **WHEN** a measurement is disregarded on a screen that lists it
- **THEN** it remains listed and marked, rather than disappearing

### Requirement: Disregarding a measurement is not rejecting the offer

The system SHALL keep a disregarded measurement distinct from an offer the user has rejected, and disregarding MUST NOT record a standing rejection.

They are different claims of different size. One says a single reading was wrong; the other says this offer is never this product and stops it being considered on every future run. Converting the first into the second on the user's behalf would hide offers with no visible trace — and a rejection persists in a way a filter's own verdict never does.

A later run MAY measure the same offer again, and that is correct: the correction applies to the recorded measurement, not to the offer.

#### Scenario: The offer can be measured again

- **WHEN** a later run sees an offer whose earlier measurement was disregarded
- **THEN** it is classified as usual and may produce a new price point

#### Scenario: No standing rejection is written

- **WHEN** a measurement is disregarded
- **THEN** no decision is recorded that would suppress the offer on future runs

#### Scenario: The two remain distinguishable

- **WHEN** a product has a disregarded measurement and a rejected offer
- **THEN** each is identifiable as what it is

### Requirement: An offer can be excluded from a product

The system SHALL let the user say, from a recorded measurement, that the offer behind it is not this product, so that no later run measures it, asks about it or announces it, and none of its measurements counts any more.

What the filter accepts it accepts again tomorrow. Withdrawing a measurement helps until the next run, and because the withdrawn one no longer counts as announced, the same wrong price is announced once more. The review queue does not reach this case, because it only asks about offers the filter was unsure of.

The exclusion MUST be the user's own choice. It MUST be offered beside the correction of a single measurement, and the two MUST be told apart by what the next run will do with the offer.

It MUST cover every measurement of that offer, and MUST leave a measurement that was withdrawn on its own with the reason it was given. An excluded offer MUST remain listed, as one entry however often it was measured, with the action that lifts the exclusion.

Lifting it MUST bring back exactly what it withdrew, and later runs MUST treat the offer as accepted: whoever lets it count again has looked at it.

The exclusion MUST last until the user lifts it, through every change to the specification. Such a change discards the other decisions, because a kept rejection would hide an offer without a trace. An excluded offer leaves one: it stays listed, together with the way back.

An offer without an address cannot be recognised again. The exclusion MUST NOT be offered for it, and a request for it MUST be refused.

#### Scenario: Later runs pass it over

- **WHEN** a run finds an offer the user has excluded
- **THEN** no price point and no question is created for it, and it is counted as decided by the user, not as rejected by a rule

#### Scenario: Its measurements stop counting

- **WHEN** an offer measured on several days is excluded
- **THEN** every figure is computed without any of those measurements

#### Scenario: The next best price is announced

- **WHEN** the offer an alert announced is excluded and the next run finds another one below the target
- **THEN** that one is announced

#### Scenario: One entry

- **WHEN** an excluded offer had been measured on ten days
- **THEN** it is listed once

#### Scenario: Lifting the exclusion

- **WHEN** an exclusion is lifted
- **THEN** the measurements it withdrew count again and the next run measures the offer

#### Scenario: The specification changes

- **WHEN** an offer is excluded and a rule of the specification is changed afterwards
- **THEN** the next run still passes it over

#### Scenario: A separate correction survives

- **WHEN** one measurement of an offer was withdrawn as implausible before the offer was excluded, and the exclusion is lifted
- **THEN** that measurement is still withdrawn, as implausible

#### Scenario: An offer without an address

- **WHEN** an offer has no address
- **THEN** only the correction of the single measurement is offered for it

### Requirement: Every derived figure reads the same filtered history

The system SHALL apply the disregarded mark once, where price history is read, so that no two surfaces can disagree about a product's price.

The figures descend from a small number of reads and are shown side by side: a current price beside a lowest price beside a delta beside a chart. A surface that kept counting a withdrawn measurement while its neighbour did not would be worse than not offering the correction at all, and the failure is silent — nothing errors, the numbers simply stop agreeing.

The alerting decision MUST read the same filtered history. It walks history to decide whether a product has already been notified, and a withdrawn measurement left in that walk would keep a product silent for a reason no screen shows.

#### Scenario: Figures move together

- **WHEN** a measurement is disregarded
- **THEN** the current price, the lowest price, the delta, the chart and the list row all change accordingly

#### Scenario: Aggregates follow

- **WHEN** a figure aggregated across products is computed
- **THEN** it is computed from the same filtered history

#### Scenario: Alerting does not walk a withdrawn measurement

- **WHEN** the alert decision examines a product's history
- **THEN** disregarded measurements are not part of the sequence it walks

### Requirement: A sent alert is never revoked

The system SHALL keep an alert that was sent, whatever later happens to the measurement it announced.

The notification arrived. The history's job is to record what happened, not what should have happened, and there is no mechanism by which a delivered push could be taken back.

Where the measurement an alert announced was later disregarded, the entry MUST say so rather than being hidden or silently recomputed. The statement MUST be derived from the measurement's own mark, so that it is true whenever it appears and absent for every entry that predates the mark.

#### Scenario: The entry stays

- **WHEN** the measurement behind a sent alert is disregarded
- **THEN** the alert entry remains listed

#### Scenario: The entry says what happened afterwards

- **WHEN** an alert's measurement was later disregarded
- **THEN** the entry states that, without changing the comparison it recorded

#### Scenario: Older entries gain nothing

- **WHEN** an alert refers to a measurement that was never disregarded
- **THEN** no such statement appears on it

### Requirement: The action states what it will move

The system SHALL make clear, before the correction is applied, which figures it will change.

The figures it moves are on screen at that moment. An action that silently rescales the chart and changes the lowest price teaches the user to distrust what they are looking at.

The action MUST NOT be gated behind a confirmation dialog. Confirmation is reserved for what cannot be undone; this can, and adding a dialog to a reversible action trains people to dismiss dialogs.

#### Scenario: Consequence named before the action

- **WHEN** the correction is offered
- **THEN** what it will change is stated

#### Scenario: No dialog for a reversible action

- **WHEN** a measurement is disregarded or an offer excluded
- **THEN** it happens without a confirmation dialog, and the reversal is offered afterwards
