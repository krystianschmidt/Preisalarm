## ADDED Requirements

### Requirement: The offer is excluded and its measurements follow

The system SHALL let the user exclude an offer wherever it is shown, and every offer of a model in one step. None of its measurements counts then, and no later run measures it, asks about it or announces it.

What the rules accept they accept again tomorrow. Withdrawing one measurement helps until the next run, and because the withdrawn one no longer counts as announced, the same wrong price is announced once more.

Whether a measurement of an offer counts MUST follow from what is known about the offer, and is worked out again with every change. So lifting an exclusion brings back exactly what it took out, and leaves a measurement the user withdrew on its own with the reason it was given.

Lifting it leaves the offer to the rules again. The exclusion itself MUST last until the user lifts it, through every change to the specification: the offer stays listed, with the way back beside it.

An offer without an address is recognised by merchant and title.

#### Scenario: Later runs pass it over

- **WHEN** a run finds an offer the user has excluded
- **THEN** no price point and no question is created for it, and it is counted as decided by the user and not as rejected by a rule

#### Scenario: Its measurements stop counting

- **WHEN** an offer measured on several days is excluded
- **THEN** every figure is computed without any of those measurements

#### Scenario: A whole model

- **WHEN** the user excludes a model that five shops sell
- **THEN** none of the five offers counts any more, nor any new one of that model, and one action brings them back

#### Scenario: The next best price is announced

- **WHEN** the offer an alert announced is excluded and the next run finds another one below the target
- **THEN** that one is announced

#### Scenario: One entry

- **WHEN** an excluded offer had been measured on ten days
- **THEN** it is listed once among the measurements

#### Scenario: Lifting the exclusion

- **WHEN** an exclusion is lifted and the offer fits
- **THEN** the measurements it took out count again at once

#### Scenario: The specification changes

- **WHEN** an offer is excluded and a rule of the specification is changed afterwards
- **THEN** the next run still passes it over

#### Scenario: A separate correction survives

- **WHEN** one measurement of an offer was withdrawn as implausible before the offer was excluded, and the exclusion is lifted
- **THEN** that measurement is still withdrawn, as implausible

## REMOVED Requirements

### Requirement: An offer can be excluded from a product

**Reason**: An exclusion marked measurements one by one and was lifted by taking the offer as confirmed, past every rule. It is an answer about the offer now, and the measurements follow.
**Migration**: Measurements excluded earlier keep that state and come back with their offer.
