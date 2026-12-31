# spec-amendment

## Purpose

How a stored specification is changed after the product exists, and what a
change to it invalidates.

The specification is the single source of truth for searching, matching,
alerting and every screen. Editing it is therefore not a form problem but a
consistency problem, and two failure shapes drive every requirement here.
Both are silent.

The first is **losing what the editing surface does not show**. Every field has
a default, so a specification rebuilt from a form validates cleanly while
missing the search queries, match rules and attribute maps that form never
drew. Nothing reports it; the product keeps running and matches different
things.

The second is **an edit that stores and does nothing**. A decision the user
once made about an offer stands on later runs: a rejection hides it, a
confirmation settles every doubt the filter raises about it. Kept past an edit,
it answers a question that is no longer asked. The constraint is stored, the
interface shows it, and for that offer it changes nothing.

## Requirements
### Requirement: A stored specification is changed by amendment

The system SHALL change a stored specification by applying a partial change to the parsed existing specification, and MUST NOT assemble a replacement from the fields an editing surface happens to expose.

Every field of the specification has a default or is optional, so a specification missing `searchQueries`, `matchRules`, `requiredAttributes` and `optionalAttributes` still validates. A replacement built from a form would therefore be accepted, stored, and would keep the product running while matching different things — with no error anywhere. The amendment rule is what makes an editing surface unable to lose what it does not show.

#### Scenario: Fields outside the change are preserved

- **WHEN** a specification carrying search queries, attribute maps, a brand allowlist, match rules and a threshold is amended in one field
- **THEN** every other field is unchanged afterwards

#### Scenario: A change to an unshown field is impossible

- **WHEN** an editing surface submits only the fields it displays
- **THEN** fields it does not display keep their stored values rather than reverting to defaults

#### Scenario: The result is validated before it is stored

- **WHEN** an amendment would produce a specification that fails validation
- **THEN** nothing is stored and the failure names the field

### Requirement: An amendment is rejected, never repaired

The system SHALL reject an invalid amendment and leave the stored specification untouched, and MUST NOT substitute a default, drop the offending field, or store a partially applied change.

A repaired specification is one the user never agreed to, running unattended against metered searches. This is the same rule the definition chat applies to generated specifications; the source of the input does not change what a wrong specification costs.

#### Scenario: Invalid value rejected

- **WHEN** an amendment contains a value the schema refuses
- **THEN** the change is rejected with the field named and the stored specification is unchanged

#### Scenario: No silent defaulting

- **WHEN** an amendment omits a required value
- **THEN** it is rejected rather than filled in with a default

#### Scenario: Partial application impossible

- **WHEN** an amendment changes several fields and one of them is invalid
- **THEN** none of the changes are stored

### Requirement: A required attribute key must be checkable, whatever its source

The system SHALL refuse a specification whose `requiredAttributes` contains a key no attribute matcher can check, and MUST name the key, regardless of whether the specification came from the definition chat or from a person editing it.

Such a key escalates **every** offer for that product to `uncertain` for as long as it is stored, and no answer in the review queue can clear it — the queue fills with questions nobody can settle. The rule already exists for generated specifications; a typed one is not safer, and an editing surface constraining the input is an affordance rather than a guarantee, because the surface is not the only way to reach the write.

The check MUST be performed by one implementation shared by both paths. Two copies drift the moment a matcher is added, and the stale copy's failure is a product that can never be reviewed.

#### Scenario: Uncheckable key refused from an edit

- **WHEN** an amendment adds a required attribute whose key no matcher checks
- **THEN** the amendment is rejected and the message names the key

#### Scenario: Checkable key accepted

- **WHEN** an amendment adds a required attribute the matcher table covers
- **THEN** it is stored

#### Scenario: One rule for both paths

- **WHEN** the set of checkable keys changes
- **THEN** both the definition chat and the editing path follow the new set without a second edit

### Requirement: Quantity and threshold basis change together

The system SHALL treat a change to `quantity` and the basis of an existing `priceThreshold` as one decision, and MUST NOT store a quantity change that leaves a total-scope threshold meaning something the user did not choose.

A target of «480 € für 4 Stück» becomes «480 € für 2 Stück» when the quantity alone is halved: the number is untouched and the target has changed. This is the same failure the project already refuses everywhere a price is displayed without its unit, at the one moment a single field can cause it.

#### Scenario: Quantity change surfaces its effect on the target

- **WHEN** the user changes the quantity of a product carrying a total-scope threshold
- **THEN** the effect on what the target means is shown before the change is stored

#### Scenario: Per-item threshold is unaffected

- **WHEN** the quantity changes on a product whose threshold is per-item
- **THEN** the target's meaning is unchanged and no adjustment is required

### Requirement: A specification change invalidates the decisions made under it

The system SHALL discard a product's recorded match decisions when a change alters a field the matching filter reads, in the same atomic operation as the change itself.

A recorded decision is consulted **before** the filter runs. An offer accepted while a specification was too vague to decide anything therefore keeps being accepted no matter what is added afterwards: the constraint is stored, the interface shows it, and the offer is never asked about again. The edit appears to work and changes nothing, which is the most expensive shape of failure available here because it produces no error.

Both verdicts MUST be discarded, not only acceptances. A change can also loosen a specification — a brand removed from the allowlist, a token dropped, a condition widened — and a retained rejection would then permanently hide offers the user has just asked to see, invisibly and for the same reason.

The rejections that matter here are the ones a **user** recorded. A rejection reached by the filter persists nothing: the offer is simply judged again on every run, so a loosened specification admits it without any help. A user's "this is not my product" is stored, is consulted ahead of the filter, and is therefore the one that would outlive the question it answered.

A change that touches no field the filter reads MUST NOT invalidate. Editing a title or a price target says nothing about whether an offer is the product.

#### Scenario: Tightening applies to offers already seen

- **WHEN** a required attribute or brand restriction is added to a product that has accepted offers
- **THEN** those offers are classified again on the next run rather than carried forward as accepted

#### Scenario: Loosening applies to offers the user rejected

- **WHEN** a restriction is removed from a product for which the user rejected an offer
- **THEN** that offer is classified again on the next run rather than staying hidden by the earlier answer

#### Scenario: A change the filter cannot see does not invalidate

- **WHEN** only the title or the price threshold is changed
- **THEN** the product's recorded decisions are kept

#### Scenario: Invalidation shares the transaction

- **WHEN** a specification change fails partway through
- **THEN** neither the specification nor the recorded decisions are modified

### Requirement: An amendment settles only the question it answers

The system SHALL resolve a product's outstanding specification question when, and only when, an amendment makes the specification able to discriminate, and MUST leave every other outstanding question for that product untouched.

The specification question exists because the specification names neither required attributes nor allowed brands. An amendment that supplies either is the answer to it. An amendment that changes a title, a search query or a price target is not — the specification is exactly as undecidable afterwards, and clearing the question would empty the queue only for the next run to refill it, teaching the user that working the queue accomplishes nothing.

Questions about individual offers — an attribute no matcher can check, a unit that could not be resolved — are not answered by an edit and MUST NOT be closed by one.

The resolution MUST be recorded as an amendment of the specification rather than as a verdict on the offers involved. Those offers were never judged; they were unjudgeable.

#### Scenario: A discriminating amendment closes the question

- **WHEN** required attributes or a brand allowlist are added to a product whose specification had neither
- **THEN** that product's outstanding specification question is no longer open
- **AND** it is recorded as settled by amending the specification, not as a verdict on any offer

#### Scenario: A non-discriminating amendment leaves the question open

- **WHEN** only the title, a search query or the price target is changed on such a product
- **THEN** the specification question stays open

#### Scenario: Offer questions are untouched

- **WHEN** a specification is amended while questions about individual offers are outstanding
- **THEN** those questions remain open

### Requirement: Learned rules survive the invalidation

The system SHALL preserve match rules learned from review answers when a specification is amended and its decisions are discarded.

The learned rules are part of the specification being edited, not part of the decisions being discarded. Losing them would undo the queue's entire purpose at the moment the user tried to improve the product, and it would be silent — a learned rule is visible only as offers that stop appearing.

#### Scenario: Learned tokens preserved through an edit

- **WHEN** a specification carrying rules learned from review answers is amended
- **THEN** those rules are still present afterwards

#### Scenario: Discarded decisions do not take the rules with them

- **WHEN** an amendment discards the product's recorded decisions
- **THEN** the specification's match rules are unchanged
