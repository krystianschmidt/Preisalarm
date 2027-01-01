## ADDED Requirements

### Requirement: An edit keeps every answer

The system SHALL store an edit and judge every known offer by it in one transaction, and MUST NOT discard what the user has said about offers.

An answer used to stand ahead of the filter without limit, so an edit had to discard it or had no effect on that offer. An answer now carries the objections it settled. A rule added later is a new objection and counts, so the edit applies to confirmed offers too and nothing needs to be thrown away.

Rules learned from answers are part of the specification and stay, unless the edit removes them.

#### Scenario: Tightening applies to confirmed offers

- **WHEN** a word is excluded that occurs in the title of an offer the user confirmed earlier
- **THEN** the offer is rejected for it, and the answer stays on record

#### Scenario: The rule is removed again

- **WHEN** that word is allowed again
- **THEN** the offer matches as before, without a question

#### Scenario: A new requirement raises its own doubt

- **WHEN** a load index is required from now on and the title of a confirmed offer states none
- **THEN** the user is asked about that offer

#### Scenario: A rejected offer stays rejected

- **WHEN** a rule is loosened that had nothing to do with the user's no
- **THEN** the offer stays out and is listed with the way back

#### Scenario: Nothing is half done

- **WHEN** an edit fails partway through
- **THEN** neither the specification nor any verdict has changed

## REMOVED Requirements

### Requirement: A specification change invalidates the decisions made under it

**Reason**: It asked the same questions again after every edit. An answer no longer hides a rule that came after it, so there is nothing to discard.
**Migration**: None. Answers from before the update settle the doubts they were given for and no rejection.

### Requirement: An amendment settles only the question it answers

**Reason**: Open questions follow from the specification and the offers. Each edit works them out again, so no single one has to be closed by hand.
**Migration**: None.

### Requirement: Learned rules survive the invalidation

**Reason**: There is no invalidation left to survive.
**Migration**: None. A learned rule stays in the specification like any other.
