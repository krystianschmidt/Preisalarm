## ADDED Requirements

### Requirement: A reached target is decided run by run, on its own basis

The system SHALL decide once per product and run, on the cheapest comparable offer that run recorded, and SHALL owe the message about a reached target when that offer's comparison value is at or below the product's price threshold.

One run records many offers under one moment, in whatever order the provider listed them. Judging the last of them is judging an arbitrary one: a run that finds 498 €, 459 € and 512 € meets a 480 € target, and a decision that looked at 512 € stays silent.

The decision MUST concern measurements of the run being evaluated and no older ones. A run may record nothing at all; the newest recorded price then belongs to an earlier run, and announcing it would present a price nobody checked today as today's.

The comparison MUST use the threshold's own basis: a total-scope target is compared against what the desired quantity costs from this offer, bought as often as it takes, never against the price of an offer that covers fewer items. An offer whose unit could not be resolved MUST NOT trigger a message about a price, because its price is not comparable, and MUST NOT keep a comparable offer of the same run from doing so.

#### Scenario: Target met on a total-scope threshold

- **WHEN** a run records an offer covering four items at 472 € total for a product with a 480 € total-scope target
- **THEN** the message is owed

#### Scenario: The cheapest offer of the run decides

- **WHEN** one run records 498 €, 459 € and 512 € for a product with a 480 € target
- **THEN** the message is owed, and it announces the offer at 459 €

#### Scenario: Yesterday's price is not announced today

- **WHEN** a run records nothing for a product whose newest recorded price, from an earlier run, meets the target
- **THEN** no message is owed

#### Scenario: Single item scaled to the desired quantity

- **WHEN** a run records an offer covering one item at 118 € for a product wanting four with a 480 € total-scope target
- **THEN** the comparison value is 472 € and the message is owed

#### Scenario: Raw offer price never used

- **WHEN** a run records an offer covering two items at 240 € for a product wanting four with a 480 € total-scope target
- **THEN** the comparison value is 480 € and the message is owed, not for 240 €, which would have been the wrong reason

#### Scenario: Target not met

- **WHEN** the comparison value of the run's cheapest comparable offer is above the threshold, and the product reports nothing else
- **THEN** no message is owed

#### Scenario: Unresolved price unit

- **WHEN** no offer the run recorded has a known bundle count
- **THEN** no message about a price is owed, regardless of the stored prices

### Requirement: Pausing or switching off silences a product

The system SHALL send nothing about a product that is paused, that was bought, or whose messages are switched off, whatever else is set for it.

Pausing MUST suppress unconditionally: it is the only complete brake the system has, and a paused product that still notifies would make pausing meaningless. Switching messages off MUST NOT stop the price from being recorded; tracking and notifying are separate decisions.

A product without a target has none to reach. Everything else it is set to report MUST be reported all the same.

#### Scenario: Paused product

- **WHEN** a price meeting the target is recorded for a paused product
- **THEN** nothing is sent

#### Scenario: Paused product with messages switched on

- **WHEN** a paused product still has its messages switched on
- **THEN** pausing wins and nothing is sent

#### Scenario: Messages switched off

- **WHEN** a price meeting the target is recorded for an active product whose messages are switched off
- **THEN** nothing is sent
- **AND** the price remains recorded

#### Scenario: Product without a target

- **WHEN** a product has no target and is set to report a new lowest price
- **THEN** a new lowest price is reported, and a reached target never is

### Requirement: A new lowest price and a fall can be reported

The system SHALL report, for a product that is set to it, a price lower than any before it, and a price that lies the chosen share below the usual one. Both work without a target.

Early on every second price is the lowest ever. Neither MUST be reported before five runs over at least five days have found a comparable price. The usual price is the middle one of the last thirty days, because a single odd price moves an average. A new low MUST be at least two percent below the one before it, measured against that earlier low and not against the day before: a price that falls by one percent a day gets clearly lower, and never does from one day to the next. These numbers are chosen, not measured.

Each low and each stretch below the limit MUST be announced once. A low whose message did not get out is still owed by the next run, as long as the price has not risen again.

#### Scenario: New lowest price

- **WHEN** a product has been searched daily for two weeks, its lowest price was 500 €, and a run finds 480 €
- **THEN** the new low is reported, with the 500 € it replaces

#### Scenario: A cent less

- **WHEN** the lowest price was 500 € and a run finds 499 €
- **THEN** nothing is reported

#### Scenario: Too early

- **WHEN** a product was first searched yesterday and today's price is lower
- **THEN** neither a low nor a fall is reported

#### Scenario: Fall below the usual price

- **WHEN** a product reports falls from 15 percent on, usually cost 600 € in the last thirty days, and a run finds 500 €
- **THEN** the fall is reported, with the usual price

#### Scenario: The low stands for days

- **WHEN** a new low was reported and the following runs find the same price
- **THEN** it is not reported again

### Requirement: Every new offer can be reported

The system SHALL report, for a product that is set to it, every offer that fits today and did not the last time it was seen, and every new classified ad, instead of a reached target once.

Within a target, if there is one: an offer above it does not count as fitting, and neither does an ad that asks more. An ad without a price fits at any. What is new is noted when a run finds it and stays noted until a message about it was delivered.

A search brings another selection every time. That an offer was missing yesterday MUST NOT make it new: what fitted when it was last seen has been told.

Only a run brings news. What begins to fit because the user changed a rule or answered a question is before their eyes, and MUST NOT be reported. A product that is switched to this way of reporting starts from then on.

#### Scenario: New offer within the target

- **WHEN** a run finds an offer nobody has had before, and it costs less than the target
- **THEN** it is reported

#### Scenario: Price fell to the target

- **WHEN** an offer known for weeks above the target costs less than it today
- **THEN** it is reported

#### Scenario: Back after a day's absence

- **WHEN** an offer that was within the target on Monday is missing on Tuesday and there again on Wednesday at the same price
- **THEN** it is not reported on Wednesday

#### Scenario: New classified ad

- **WHEN** a run finds an ad that was not there before and asks no more than the target, or does not say what it asks
- **THEN** it is reported, with its price where it names one

#### Scenario: A loosened rule is no news

- **WHEN** the user removes a required term and ten known offers fit from then on
- **THEN** none of them is reported

#### Scenario: Not delivered

- **WHEN** a new offer could not be reported because the server was unreachable
- **THEN** the next run that still finds it reports it

### Requirement: An ad within the target is reported to whoever waits for the target

The system SHALL report every new classified ad that asks no more than the target, once, also for a product that reports only its reached target.

An ad is no measurement and can therefore not reach the target by itself, and it is gone within a day. It MUST be reported only where its price is known and its title leaves nothing open, and not while the best measured price is within the target: that was told.

#### Scenario: No shop is that cheap

- **WHEN** the target is 250 €, the cheapest shop asks 299 €, and a new ad asks 240 €
- **THEN** the ad is reported, and the next run that finds it again stays silent

#### Scenario: A shop is as cheap

- **WHEN** the best measured price is within the target and was reported
- **THEN** a new ad is not reported

#### Scenario: Nobody knows whether it is the right one

- **WHEN** the title of the ad does not say which size it is
- **THEN** it is listed with the product and not reported

### Requirement: One run sends one message about a product

The system SHALL send at most one message per product and run, and MUST name the most important reason: the reached target, then the fall, then the new low, then new offers.

A reached target is often a new low as well, and several sounds for one offer are the quickest way to have all of them switched off. What else is new MUST be named below the reason. Four offers are named, the rest is counted.

#### Scenario: Three reasons at once

- **WHEN** a run finds an offer that reaches the target, is a new low and was not there before
- **THEN** one message is sent, about the target, and it also says what the lowest price was

#### Scenario: Seven new offers

- **WHEN** a run brings seven new offers for a product that reports every one
- **THEN** one message names four of them and says that there are three more

### Requirement: Quiet hours hold a message back

The system SHALL let the user name hours in which no message arrives, and MUST have a message from that time arrive at their end.

Searching goes on. The message is handed over at once, together with the moment it is to arrive, and the notification server keeps it: waiting here would be a second queue that has to survive every restart. The hours are those of the worker's time zone, and hold for every message, the one about a standstill included. A test message is asked for and looked at, and arrives at once.

#### Scenario: Found at night

- **WHEN** the quiet hours are 22:00 to 07:00 and a run at 03:00 owes a message
- **THEN** it is handed over at 03:00 and arrives at 07:00

#### Scenario: Found in the daytime

- **WHEN** the quiet hours are 22:00 to 07:00 and a run at 12:00 owes a message
- **THEN** it arrives at once

#### Scenario: The clock is changed in that night

- **WHEN** the quiet hours end at 07:00 in the night in which the clock is put forward
- **THEN** the message arrives at 07:00 of the new time

### Requirement: A message leads back to the application

The system SHALL add to every message a way to the product in the application, if the user has said where it can be reached. Without that, a message leads to the offer only.

Where a message is about a single offer, tapping it opens the offer and a button leads to the product. Where it is about several, tapping it opens the product. Nobody but the user knows the address under which the phone reaches the application, so it MUST NOT be guessed.

#### Scenario: Single offer

- **WHEN** an address is set and a message is about one offer
- **THEN** tapping it opens the offer, and a button opens the product

#### Scenario: Several new offers

- **WHEN** an address is set and a message names several new offers
- **THEN** tapping it opens the product

#### Scenario: No address set

- **WHEN** no address is set
- **THEN** the message carries no button and no address of the application

## MODIFIED Requirements

### Requirement: The same good price is announced once

The system SHALL NOT announce the same good price repeatedly. A product whose reached target has been announced MUST stay silent about it while its price remains at or below the threshold, and MUST become eligible again only after the price has risen above the threshold in between.

Without this, a run repeated daily re-announces the same offer every day, and the user turns notifications off — which costs more than never having built them.

Eligibility MUST be determined from stored data alone, so the rule survives a restart and does not depend on anything held in memory between runs.

The price of a run is that of its cheapest comparable offer. The rule walks back run by run: a dearer offer recorded beside a cheap one is not a price rise, and an announcement counts for the whole stretch, whichever merchant is the cheapest today.

**The history this rule walks MUST exclude disregarded measurements.** The rule is derived rather than stored precisely so that it always reflects the recorded history; a measurement the user has withdrawn is no longer part of that history, and leaving it in the walk would keep a product silent because of a reading the user disowned — with nothing on any screen to explain the silence.

A product that reports every new offer says more than that by the user's own choice. What it MUST NOT do is say the same twice: a further message names offers that were not named before.

#### Scenario: Second run at the same good price stays silent

- **WHEN** a product was alerted yesterday and today's price point is also at or below the threshold
- **THEN** no alert is owed

#### Scenario: Price rises above the target and falls again

- **WHEN** a product was alerted, its price later rose above the threshold, and a new price point is again at or below it
- **THEN** an alert is owed again

#### Scenario: Price improves further while already below target

- **WHEN** a product was alerted and a later price point is lower still but the price never rose above the threshold in between
- **THEN** no alert is owed

#### Scenario: A dearer offer of the same run is not a price rise

- **WHEN** a product was alerted, and every run since then recorded an offer below the threshold together with a dearer one above it
- **THEN** no alert is owed

#### Scenario: Another merchant takes over the same good price

- **WHEN** a product was alerted for one merchant's offer and today a different merchant is the cheapest, without the price having risen above the threshold in between
- **THEN** no alert is owed

#### Scenario: Decision survives a restart

- **WHEN** the decision is made in a fresh process with no prior state in memory
- **THEN** it reaches the same conclusion, from stored data alone

#### Scenario: A price point is never alerted twice

- **WHEN** the same price point is evaluated twice
- **THEN** at most one alert exists for it

#### Scenario: A withdrawn measurement stops suppressing

- **WHEN** the alerted measurement that is keeping a product silent is disregarded
- **THEN** the decision is made from the remaining history, as though that measurement had not been recorded

#### Scenario: Withdrawing does not send anything

- **WHEN** a measurement is disregarded
- **THEN** no alert is sent as part of that action, and the next scheduled run decides

#### Scenario: The same offers on the next day

- **WHEN** a product reports every new offer, and a run finds only offers that were reported before
- **THEN** no alert is owed

### Requirement: Notification delivery

The system SHALL deliver a message as an HTTP request to the configured ntfy server and topic, carrying a title that names the reason and the product, the price and what it was compared with, each with its unit, and the merchant. Tapping the notification MUST open the offer where it is about a single one. The address MUST NOT stand in the text as well: a real one is several times longer than everything else there.

What the price was compared with depends on the reason: the target, the usual price, or the lowest one so far. That one comes first.

Where the offer does not sell the wanted quantity, the text MUST also state what it does sell and at what price. The shop shows that amount and not the one compared, and a reader who finds 182,72 € where 365,44 € was announced doubts the wrong one.

Where the offer costs less than half of what such a one usually does, the text MUST say so and name the usual price. That is where the wrong thing is announced most often, and a real bargain deserves a close look just the same.

Every product title SHALL be deliverable. Titles are written by people and by a language model: a dash, a currency sign or an emoji is ordinary in them and MUST NOT decide whether an alert arrives. The message is therefore sent as a document, not as request headers, which cannot carry such characters.

The topic MUST be read from the environment and MUST NOT appear in log output or error messages: ntfy has no authentication by default, so the topic is the only thing preventing a stranger from reading the notifications.

#### Scenario: Alert delivered

- **WHEN** an alert is sent for a product whose target was reached
- **THEN** a request is made to the configured server and topic
- **AND** the text carries the price, the target, the unit of both and the merchant, and tapping it opens the offer

#### Scenario: Offer of another quantity

- **WHEN** four tyres are wanted and the announced offer sells two for 182,72 €
- **THEN** the text states 365,44 € for four and, on a line of its own, that the offer is two for 182,72 €

#### Scenario: Strikingly cheap

- **WHEN** an offer at 480 € reaches the target and such a one usually costs 1.900 €
- **THEN** the text says that it is strikingly cheap and what is usual

#### Scenario: A title with characters outside Latin-1 arrives

- **WHEN** the product is called „Reifen – 4 Stück ≤ 480 €“
- **THEN** the alert is delivered with exactly that title

#### Scenario: Topic missing

- **WHEN** an alert is to be sent and no topic is configured
- **THEN** the system reports a configuration error naming the missing variable
- **AND** makes no request

#### Scenario: Topic kept out of diagnostics

- **WHEN** delivery fails and the failure is reported
- **THEN** the reported message does not contain the topic

#### Scenario: Fall in price

- **WHEN** a fall is reported for a product without a target
- **THEN** the text says what it usually costs and how many percent less it is, and names no target

### Requirement: Sent alerts are recorded

The system SHALL record every successfully delivered alert with the product, its reason, the price point it was about, the time, the channel, and **the comparison it decided on**.

The record MUST be written only after delivery succeeds. It is what the deduplication rule reads, so recording an undelivered alert would silence a product that was never notified.

The comparison is recorded because the record is also the only account of *why* the alert fired, and every input to that comparison lives in the product's specification, which is editable afterwards. Reading the present specification to explain a past alert would produce a reason that was never the reason — a falsehood that appears the moment somebody adjusts a target, and appears on the screen whose purpose is traceability.

The comparison is stored as it was applied, as the raw values the decision read: the threshold amount, the basis both sides were compared on, the value that was compared against it, and the quantity that basis refers to. The compared value is not recoverable afterwards — deriving it from the price point needs the offer's bundle count *and* the desired quantity — and the quantity is what decides whether an amount means "per item" or "for the whole set".

A message about a reached target always has all of them. Any other may have been sent without a target, and one that names nothing but classified ads is about no price at all; these MUST be recorded without what they did not have. The text MUST be kept as it was sent, because a message about several offers can be explained by nothing else, and so MUST the moment it was to arrive where the quiet hours held it back.

#### Scenario: Successful delivery recorded

- **WHEN** an alert is delivered successfully
- **THEN** a record exists linking the product and the price point, with a timestamp and the channel

#### Scenario: The deciding comparison is recorded

- **WHEN** an alert about a reached target is delivered successfully
- **THEN** the record carries the threshold amount, the basis, the compared value and the quantity the decision used

#### Scenario: A later edit does not change the record

- **WHEN** the product's threshold is changed after an alert was recorded
- **THEN** the stored alert still carries the threshold that was in force when it fired

#### Scenario: A later change of set size does not change the record

- **WHEN** the product's quantity is changed after an alert was recorded
- **THEN** the stored alert still carries the quantity that was in force when it fired

#### Scenario: Record precedes the next decision

- **WHEN** an alert has been recorded and the decision runs again for the same price point
- **THEN** the recorded alert is what makes the second decision decline

#### Scenario: Only classified ads

- **WHEN** a message about two new ads is delivered
- **THEN** the record holds its text and its reason, and neither a price point nor a compared value

## REMOVED Requirements

### Requirement: An alert is owed only when the target is met on its own basis

**Reason**: A reached target is no longer the only reason for a message.
**Migration**: The rule about the target is unchanged and stands in „A reached target is decided run by run, on its own basis“. Products keep reporting as they did until somebody changes it.

### Requirement: Suppression rules

**Reason**: It said that a product without a target never reports anything. Now it can.
**Migration**: The rest stands in „Pausing or switching off silences a product“.
