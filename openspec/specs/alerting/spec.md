# alerting

## Purpose

Deciding whether a recorded price warrants notifying the user, and delivering that notification. Covers the threshold decision and its basis, the suppression rules, the deduplication rule and its reset condition, the delivery contract, failure handling, and the record kept of what was sent.

The deduplication rule is the substance. The interface promises to notify "nur einmal, bis der Preis wieder über das Ziel steigt", and the concept names alert dedup as load-bearing. Deduplicating per price point would not keep that promise: it prevents alerting twice for one measurement and does nothing about announcing the same standing offer every day. A notification the user turns off costs more than never having built it.

Delivery goes through ntfy, which has no authentication — the topic is the access control, and is treated as a secret accordingly.

## Requirements

### Requirement: An alert is owed only when the target is met on its own basis

The system SHALL decide that an alert is owed when a recorded price point's comparison value is at or below the product's price threshold.

The comparison MUST use the threshold's own basis — a total-scope target is compared against the per-unit price multiplied by the desired quantity, never against the raw offer price. A price point whose unit could not be resolved MUST NOT trigger an alert, because its price is not comparable.

#### Scenario: Target met on a total-scope threshold

- **WHEN** a price point covering four items at 472 € total is recorded for a product with a 480 € total-scope target
- **THEN** an alert is owed

#### Scenario: Single item scaled to the desired quantity

- **WHEN** a price point covering one item at 118 € is recorded for a product wanting four with a 480 € total-scope target
- **THEN** the comparison value is 472 € and an alert is owed

#### Scenario: Raw offer price never used

- **WHEN** a price point covering two items at 240 € is recorded for a product wanting four with a 480 € total-scope target
- **THEN** the comparison value is 480 € and an alert is owed — not 240 €, which would have been owed for the wrong reason

#### Scenario: Target not met

- **WHEN** a price point's comparison value is above the threshold
- **THEN** no alert is owed

#### Scenario: Unresolved price unit

- **WHEN** a price point has no recorded bundle count
- **THEN** no alert is owed, regardless of the stored price

### Requirement: Suppression rules

The system SHALL suppress an alert, regardless of the price, when the product is paused, when notification is disabled for it, or when it carries no price threshold.

Pausing MUST suppress unconditionally — it is the only complete brake the system has, and a paused product that still notifies would make pausing meaningless. Disabling notification MUST NOT stop the price point from being recorded; tracking and notifying are separate decisions.

#### Scenario: Paused product

- **WHEN** a price point meeting the target is recorded for a paused product
- **THEN** no alert is owed

#### Scenario: Paused product with notification enabled

- **WHEN** a paused product still has notification enabled
- **THEN** pausing wins and no alert is owed

#### Scenario: Notification disabled

- **WHEN** a price point meeting the target is recorded for an active product whose notification is disabled
- **THEN** no alert is owed
- **AND** the price point remains recorded

#### Scenario: Product without a threshold

- **WHEN** a product carries no price threshold
- **THEN** no alert is ever owed for it

### Requirement: The same good price is announced once

The system SHALL NOT announce the same good price repeatedly. A product that has already been alerted MUST stay silent while its price remains at or below the threshold, and MUST become eligible again only after the price has risen above the threshold in between.

Without this, a run repeated daily re-announces the same offer every day, and the user turns notifications off — which costs more than never having built them.

Eligibility MUST be determined from stored data alone, so the rule survives a restart and does not depend on anything held in memory between runs.

#### Scenario: Second run at the same good price stays silent

- **WHEN** a product was alerted yesterday and today's price point is also at or below the threshold
- **THEN** no alert is owed

#### Scenario: Price rises above the target and falls again

- **WHEN** a product was alerted, its price later rose above the threshold, and a new price point is again at or below it
- **THEN** an alert is owed again

#### Scenario: Price improves further while already below target

- **WHEN** a product was alerted and a later price point is lower still but the price never rose above the threshold in between
- **THEN** no alert is owed

#### Scenario: Decision survives a restart

- **WHEN** the decision is made in a fresh process with no prior state in memory
- **THEN** it reaches the same conclusion, from stored data alone

#### Scenario: A price point is never alerted twice

- **WHEN** the same price point is evaluated twice
- **THEN** at most one alert exists for it

### Requirement: Notification delivery

The system SHALL deliver an alert as an HTTP request to the configured ntfy server and topic, carrying a title naming the product, the price with its unit, the merchant, and a link to the offer.

The topic MUST be read from the environment and MUST NOT appear in log output or error messages: ntfy has no authentication by default, so the topic is the only thing preventing a stranger from reading the notifications.

#### Scenario: Alert delivered

- **WHEN** an alert is sent for a product whose target was reached
- **THEN** a request is made to the configured server and topic
- **AND** the body carries the price, its unit, the merchant and the offer link

#### Scenario: Topic missing

- **WHEN** an alert is to be sent and no topic is configured
- **THEN** the system reports a configuration error naming the missing variable
- **AND** makes no request

#### Scenario: Topic kept out of diagnostics

- **WHEN** delivery fails and the failure is reported
- **THEN** the reported message does not contain the topic

### Requirement: Delivery failure is explicit and does not abort the run

The system SHALL treat a failed delivery as a reportable outcome rather than an exception that ends processing.

One unreachable server MUST NOT prevent other products from being processed — the same per-product isolation the rest of the pipeline follows. A failed delivery MUST NOT be recorded as sent, because the record is what suppresses future alerts, and a phantom record would silence a product that was never actually notified.

#### Scenario: Server unreachable

- **WHEN** the ntfy server cannot be reached
- **THEN** the failure is reported as a result rather than thrown past the caller

#### Scenario: Failed delivery is not recorded

- **WHEN** delivery fails
- **THEN** no alert record is written
- **AND** the product remains eligible for an alert on the next run

#### Scenario: Provider rejects the request

- **WHEN** the server responds with a non-success status
- **THEN** the failure carries that status and no alert record is written

### Requirement: Sent alerts are recorded

The system SHALL record every successfully delivered alert with the product, the price point that triggered it, the time, the channel, and **the comparison it decided on**.

The record MUST be written only after delivery succeeds. It is what the deduplication rule reads, so recording an undelivered alert would silence a product that was never notified.

The comparison is recorded because the record is also the only account of *why* the alert fired, and every input to that comparison lives in the product's specification, which is editable afterwards. Reading the present specification to explain a past alert would produce a reason that was never the reason — a falsehood that appears the moment somebody adjusts a target, and appears on the screen whose purpose is traceability.

The comparison is stored as it was applied, as the raw values the decision read: the threshold amount, the basis both sides were compared on, the value that was compared against it, and the quantity that basis refers to. The compared value is not recoverable afterwards — deriving it from the price point needs the offer's bundle count *and* the desired quantity — and the quantity is what decides whether an amount means "per item" or "for the whole set". A product without a threshold cannot produce an alert, so all of these are present for every alert recorded from now on.

#### Scenario: Successful delivery recorded

- **WHEN** an alert is delivered successfully
- **THEN** a record exists linking the product and the price point, with a timestamp and the channel

#### Scenario: The deciding comparison is recorded

- **WHEN** an alert is delivered successfully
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
