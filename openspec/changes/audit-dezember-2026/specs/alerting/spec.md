## MODIFIED Requirements

### Requirement: An alert is owed only when the target is met on its own basis

The system SHALL decide once per product and run, on the cheapest comparable offer that run recorded, and SHALL owe an alert when that offer's comparison value is at or below the product's price threshold.

One run records many offers under one moment, in whatever order the provider listed them. Judging the last of them is judging an arbitrary one: a run that finds 498 €, 459 € and 512 € meets a 480 € target, and an alert that looked at 512 € stays silent.

The decision MUST concern measurements of the run being evaluated and no older ones. A run may record nothing at all; the newest recorded price then belongs to an earlier run, and announcing it would present a price nobody checked today as today's.

The comparison MUST use the threshold's own basis — a total-scope target is compared against what the desired quantity costs from this offer, bought as often as it takes, never against the price of an offer that covers fewer items. An offer whose unit could not be resolved MUST NOT trigger an alert, because its price is not comparable, and MUST NOT keep a comparable offer of the same run from doing so.

#### Scenario: Target met on a total-scope threshold

- **WHEN** a run records an offer covering four items at 472 € total for a product with a 480 € total-scope target
- **THEN** an alert is owed

#### Scenario: The cheapest offer of the run decides

- **WHEN** one run records 498 €, 459 € and 512 € for a product with a 480 € target
- **THEN** an alert is owed, and it announces the offer at 459 €

#### Scenario: Yesterday's price is not announced today

- **WHEN** a run records nothing for a product whose newest recorded price, from an earlier run, meets the target
- **THEN** no alert is owed

#### Scenario: Single item scaled to the desired quantity

- **WHEN** a run records an offer covering one item at 118 € for a product wanting four with a 480 € total-scope target
- **THEN** the comparison value is 472 € and an alert is owed

#### Scenario: Raw offer price never used

- **WHEN** a run records an offer covering two items at 240 € for a product wanting four with a 480 € total-scope target
- **THEN** the comparison value is 480 € and an alert is owed — not 240 €, which would have been owed for the wrong reason

#### Scenario: Target not met

- **WHEN** the comparison value of the run's cheapest comparable offer is above the threshold
- **THEN** no alert is owed

#### Scenario: Unresolved price unit

- **WHEN** no offer the run recorded has a known bundle count
- **THEN** no alert is owed, regardless of the stored prices

### Requirement: Notification delivery

The system SHALL deliver an alert as an HTTP request to the configured ntfy server and topic, carrying a title naming the product, the price and the target it was compared with, each with its unit, and the merchant. Tapping the notification MUST open the offer. The address MUST NOT stand in the text as well: a real one is several times longer than everything else there.

Where the offer does not sell the wanted quantity, the text MUST also state what it does sell and at what price. The shop shows that amount and not the one compared, and a reader who finds 182,72 € where 365,44 € was announced doubts the wrong one.

Every product title SHALL be deliverable. Titles are written by people and by a language model: a dash, a currency sign or an emoji is ordinary in them and MUST NOT decide whether an alert arrives. The message is therefore sent as a document, not as request headers, which cannot carry such characters.

The topic MUST be read from the environment and MUST NOT appear in log output or error messages: ntfy has no authentication by default, so the topic is the only thing preventing a stranger from reading the notifications.

#### Scenario: Alert delivered

- **WHEN** an alert is sent for a product whose target was reached
- **THEN** a request is made to the configured server and topic
- **AND** the text carries the price, the target, the unit of both and the merchant, and tapping it opens the offer

#### Scenario: Offer of another quantity

- **WHEN** four tyres are wanted and the announced offer sells two for 182,72 €
- **THEN** the text states 365,44 € for four and, on a line of its own, that the offer is two for 182,72 €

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

### Requirement: Delivery failure is explicit and does not abort the run

The system SHALL treat a failed delivery as a reportable outcome rather than an exception that ends processing, and SHALL enter it into the run's failures with the product and the reason.

An alert that was due and did not go out is the one failure the user cannot notice by themselves: the interface shows the target as reached, and the silence of the phone looks like every other day. A failure that is only returned and then dropped is the same silence.

One unreachable server MUST NOT prevent other products from being processed — the same per-product isolation the rest of the pipeline follows. A server that accepts the connection and never answers MUST be given up on after a stated time. A failed delivery MUST NOT be recorded as sent, because the record is what suppresses future alerts, and a phantom record would silence a product that was never actually notified.

#### Scenario: Server unreachable

- **WHEN** the ntfy server cannot be reached
- **THEN** the failure is reported as a result rather than thrown past the caller

#### Scenario: Failed delivery appears in the run

- **WHEN** an alert was owed and could not be delivered
- **THEN** the run's record names the product and says that its alert was not delivered, and why

#### Scenario: Failed delivery is not recorded

- **WHEN** delivery fails
- **THEN** no alert record is written
- **AND** the product remains eligible for an alert on the next run

#### Scenario: Provider rejects the request

- **WHEN** the server responds with a non-success status
- **THEN** the failure carries that status and no alert record is written

#### Scenario: Server never answers

- **WHEN** the server accepts the request and does not respond
- **THEN** the attempt ends after the time limit and is reported like any other failure
