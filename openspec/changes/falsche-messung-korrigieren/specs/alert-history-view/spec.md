## MODIFIED Requirements

### Requirement: Every alert that was sent is visible

The system SHALL present the record of alerts it has sent, newest first, with the product, the price that triggered the alert, and when it was sent.

The record exists today and is read only by the deduplication rule. That makes the rule's effect — not being told the same thing twice — impossible to check from the outside: a user who thinks an alert was missed, or arrived twice, has nowhere to look.

An entry MUST link to the product it belongs to, and to the offer if the triggering price point carries a URL.

**An alert whose measurement was later disregarded MUST still be listed.** It was sent; a delivered notification cannot be taken back, and this screen records what happened rather than what should have. Hiding the entry would remove the only evidence of a push the user actually received — and it is exactly the entry they would go looking for, because a wrong measurement is a likely reason an alert seemed wrong.

The entry MUST say that the measurement was afterwards disregarded, and MUST NOT change the comparison it recorded. That statement MUST be derived from the measurement's own mark rather than stored on the alert, so it is true whenever it appears and simply absent on every entry whose measurement was never disregarded — the same reason nothing here is ever backfilled.

#### Scenario: Sent alerts listed

- **WHEN** alerts have been sent
- **THEN** each is shown with its product, its triggering price and the time it was sent

#### Scenario: Newest first

- **WHEN** several alerts exist
- **THEN** they are ordered with the most recent first

#### Scenario: Grouped by age

- **WHEN** alerts from different days are shown
- **THEN** they are grouped so that "was there anything today" is answerable at a glance

#### Scenario: Nothing sent yet

- **WHEN** no alert has ever been sent
- **THEN** the screen says so as a state, rather than showing an empty list

#### Scenario: An alert on a withdrawn measurement stays listed

- **WHEN** the measurement an alert announced is disregarded
- **THEN** the entry remains in the list

#### Scenario: The entry says what happened afterwards

- **WHEN** a listed alert's measurement was disregarded
- **THEN** the entry states that, and the amounts it recorded are unchanged

#### Scenario: Untouched entries say nothing

- **WHEN** an alert's measurement was never disregarded
- **THEN** no such statement appears on its entry
