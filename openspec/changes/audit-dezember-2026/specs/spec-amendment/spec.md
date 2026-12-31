## MODIFIED Requirements

### Requirement: A required attribute key must be checkable, whatever its source

The system SHALL refuse a specification whose `requiredAttributes` contains a key no attribute matcher can check, or a value that key's matcher cannot read, regardless of whether the specification came from the definition chat or from a person editing it. The refusal MUST name the key, and for an unreadable value also the values that are possible.

An uncheckable key escalates **every** offer for that product to `uncertain` for as long as it is stored, and no answer in the review queue can clear it — the queue fills with questions nobody can settle. An unreadable value is the opposite failure and just as silent: `size: „XL“` has a matcher and still rules out nothing. The rule already exists for generated specifications; a typed one is not safer, and an editing surface constraining the input is an affordance rather than a guarantee, because the surface is not the only way to reach the write.

A key without a matcher whose value is also one of the required tokens MUST be accepted: the title is then searched for exactly that value, so the requirement has its effect.

The check MUST be performed by one implementation shared by both paths. Two copies drift the moment a matcher is added, and the stale copy's failure is a product that can never be reviewed.

#### Scenario: Uncheckable key refused from an edit

- **WHEN** an amendment adds a required attribute whose key no matcher checks
- **THEN** the amendment is rejected and the message names the key

#### Scenario: Unreadable value refused

- **WHEN** an amendment sets the required attribute `size` to `XL`
- **THEN** the amendment is rejected and the message names the attribute, the value and what is possible instead

#### Scenario: Checkable key accepted

- **WHEN** an amendment adds a required attribute the matcher table covers, with a value it can read
- **THEN** it is stored

#### Scenario: Uncheckable key settled by a token

- **WHEN** a specification requires the attribute `run_flat` with the value `Runflat` and also requires the token `Runflat`
- **THEN** it is stored

#### Scenario: One rule for both paths

- **WHEN** the set of checkable keys changes
- **THEN** both the definition chat and the editing path follow the new set without a second edit

### Requirement: A specification change invalidates the decisions made under it

The system SHALL discard a product's recorded match decisions when a change alters a field the matching filter reads, in the same atomic operation as the change itself.

A recorded decision answers the question whether an offer is this product, and the specification is what that question means. Kept past a change, it answers a question that is no longer asked.

Both verdicts MUST be discarded. A rejection the user recorded is decisive on every run, so one that survives a loosened specification — a brand removed from the allowlist, a token dropped, a condition widened — permanently hides an offer the user has just asked to see. A confirmation settles every doubt the filter raises, so one that survives a sharpened specification also settles the doubt a new requirement raises, and the user is never asked. Neither produces an error.

An offer the user excluded from its recorded measurement is the one exception. It stays listed as excluded, with the way back beside it, so keeping that decision hides nothing.

The rejections that matter here are the ones a **user** recorded. A rejection reached by the filter persists nothing: the offer is simply judged again on every run, so a loosened specification admits it without any help.

A change that touches no field the filter reads MUST NOT invalidate. Editing a title or a price target says nothing about whether an offer is the product.

#### Scenario: Tightening applies to offers already seen

- **WHEN** a required attribute or brand restriction is added to a product that has accepted offers
- **THEN** those offers are classified again on the next run rather than carried forward as accepted

#### Scenario: A new requirement raises its own doubt

- **WHEN** a load index is added as a required attribute and the title of a previously confirmed offer states none
- **THEN** the next run asks about that offer instead of recording it on the strength of the earlier answer

#### Scenario: Loosening applies to offers the user rejected

- **WHEN** a restriction is removed from a product for which the user rejected an offer
- **THEN** that offer is classified again on the next run rather than staying hidden by the earlier answer

#### Scenario: An excluded offer stays excluded

- **WHEN** a restriction is removed from a product from which the user excluded an offer
- **THEN** that offer is still passed over and still listed as excluded

#### Scenario: A change the filter cannot see does not invalidate

- **WHEN** only the title or the price threshold is changed
- **THEN** the product's recorded decisions are kept

#### Scenario: Invalidation shares the transaction

- **WHEN** a specification change fails partway through
- **THEN** neither the specification nor the recorded decisions are modified
