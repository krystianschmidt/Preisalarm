## MODIFIED Requirements

### Requirement: The same good price is announced once

The system SHALL NOT announce the same good price repeatedly. A product that has already been alerted MUST stay silent while its price remains at or below the threshold, and MUST become eligible again only after the price has risen above the threshold in between.

Without this, a run repeated daily re-announces the same offer every day, and the user turns notifications off — which costs more than never having built them.

Eligibility MUST be determined from stored data alone, so the rule survives a restart and does not depend on anything held in memory between runs.

The price of a run is that of its cheapest comparable offer. The rule walks back run by run: a dearer offer recorded beside a cheap one is not a price rise, and an announcement counts for the whole stretch, whichever merchant is the cheapest today.

**The history this rule walks MUST exclude disregarded measurements.** The rule is derived rather than stored precisely so that it always reflects the recorded history; a measurement the user has withdrawn is no longer part of that history, and leaving it in the walk would keep a product silent because of a reading the user disowned — with nothing on any screen to explain the silence.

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
