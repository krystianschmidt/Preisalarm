# product-mutation

## Purpose

Creating a tracked product and changing it afterwards. Covers creation, pausing and resuming, deleting with its dependent records, editing the price threshold and the specification itself, toggling alerting, the validation every write passes through, and the guarantee that the stored specification and its lifted columns never disagree.

What an edit to the specification *invalidates* is a separate capability (`spec-amendment`); this one is about the surface offered and the write performed.

The specification is what search, matching and alerting all derive from, so a wrong one does not fail loudly — it keeps producing wrong results quietly. That is what makes this path part of correctness rather than convenience.

Producing the specification in the first place is a separate capability (`product-definition`); this one is about writing it down and everything that happens to it afterwards.

## Requirements

### Requirement: A product can be created

The system SHALL create a tracked product from a validated specification.

This capability covered changing and deleting a product only, because nothing outside the development seed could make one. That left the tool unusable by its own user: every screen read products, and the only way to add one was to edit source and wipe the database.

A new product MUST start active with alerting on. Creating something that is immediately dormant would make the first run look broken; both are reversible with one click on the detail screen.

#### Scenario: Product created from a specification

- **WHEN** a valid specification is submitted
- **THEN** a product is stored and appears in the product list

#### Scenario: New product is tracked

- **WHEN** a product is created
- **THEN** it is active and its alerting is enabled

#### Scenario: The worker picks it up

- **WHEN** a product is created
- **THEN** the next scheduled run includes it

#### Scenario: Invalid specification creates nothing

- **WHEN** a specification the schema rejects is submitted
- **THEN** no product is created and the offending field is named

### Requirement: The threshold is lifted on creation, not only on edit

The system SHALL write the price threshold into the lifted `threshold_amount` and `threshold_scope` columns when a product is created, in the same transaction as the specification itself.

The threshold lives twice — inside `spec_json` and in the lifted columns the worker and the list read. Threshold *edits* already handle this in one transaction. Creation writing only the specification would produce a product whose target the interface shows and the worker cannot see, which is worse than an edit going wrong: it would never have worked, so there is no "it used to be fine" to notice.

A product created without a threshold is allowed — it is tracked and never alerts — but the two representations MUST agree about that too.

#### Scenario: Threshold readable from the lifted columns

- **WHEN** a product is created with a price threshold
- **THEN** the lifted columns carry the same amount and scope as the stored specification

#### Scenario: Product without a threshold

- **WHEN** a product is created with no price threshold
- **THEN** the lifted columns are empty and the product is tracked without alerting on a target

#### Scenario: Creation is atomic

- **WHEN** any part of creating a product fails
- **THEN** nothing is written

### Requirement: Pausing and resuming a tracked product

The system SHALL let the user stop and restart tracking for a single product without affecting any other product.

A paused product MUST retain its specification, its price history and its recorded matches — pausing suspends future work, it does not discard past results. A paused product MUST NOT be returned for a scheduled run, and MUST NOT produce alerts.

#### Scenario: Active product is paused

- **WHEN** the user pauses an active product
- **THEN** its status becomes paused
- **AND** its price history and matches are unchanged

#### Scenario: Paused product is resumed

- **WHEN** the user resumes a paused product
- **THEN** its status becomes active and it is eligible for the next scheduled run

#### Scenario: Pausing affects one product only

- **WHEN** one product is paused while others are active
- **THEN** the other products' statuses are unchanged

### Requirement: Deleting a product removes its dependent records

The system SHALL delete a product together with everything that belongs to it: its price points, matches, review items and alerts.

No orphaned record may survive a deletion. Deletion MUST require an explicit confirmation, because it discards price history that cannot be recovered — the history was measured over time and re-collecting it is not possible.

#### Scenario: Product deleted with its history

- **WHEN** a product with price points, matches, review items and alerts is deleted
- **THEN** the product and all of those records are gone
- **AND** no record referencing the deleted product remains

#### Scenario: Deletion requires confirmation

- **WHEN** the user triggers deletion
- **THEN** the deletion happens only after an explicit confirmation step

#### Scenario: Other products untouched

- **WHEN** one product is deleted
- **THEN** other products and their price points remain intact

### Requirement: The specification can be edited after creation

The system SHALL let the user change a product's specification after it was created: its required attributes, brand allowlist, quantity, condition, search queries, match rules, title and category.

Until now a specification was written once by the definition chat and then frozen apart from its price target. That makes a product defined too vaguely permanently unusable — the review queue raises a question about it that the interface offers no way to settle, and the product goes on spending search quota every night producing offers that can only be filed as unanswerable.

`type` MUST NOT be editable. It selects which of the remaining fields carry meaning, so changing it makes the product's price history the answer to a different question.

Every edit MUST go through amendment, MUST be validated before storage, and MUST be rejected rather than repaired.

#### Scenario: A vague specification is sharpened

- **WHEN** the user adds required attributes or a brand allowlist to a product that had neither
- **THEN** the stored specification carries them
- **AND** the filter can decide offers for that product on the next run

#### Scenario: Search queries are editable

- **WHEN** the user changes a product's search queries
- **THEN** the next run searches for what was stored

#### Scenario: The product type is fixed

- **WHEN** the editing surface is shown
- **THEN** the product's type is displayed and cannot be changed

#### Scenario: A rejected edit leaves the product running

- **WHEN** an edit is rejected
- **THEN** the stored specification is unchanged and the product continues under it

### Requirement: Editing warns about the decisions it discards

The system SHALL tell the user, before storing a change that alters what the filter reads, that the product's recorded match decisions will be discarded and previously answered review questions may be asked again.

The consequence is real and is the user's to accept: it is what makes the sharpening apply to offers already seen. Presenting the edit as free would surprise them with a refilled queue and no stated cause.

#### Scenario: Consequence stated before storing

- **WHEN** the user submits a change to a field the filter reads
- **THEN** the effect on recorded decisions is stated before the change is stored

#### Scenario: No warning where there is no consequence

- **WHEN** the user changes only the title or the price target
- **THEN** no such warning is shown, because no decision is discarded

### Requirement: Editing the price threshold

The system SHALL let the user change a product's price threshold: its amount, its scope, or both. The user MUST also be able to remove the threshold entirely, leaving the product tracked without alerting.

Changing the scope MUST NOT silently reinterpret the amount: switching from per-item to total changes what the number means, and the user must be shown the effect before it is stored.

The threshold edit MUST use the same write path as every other specification change, so that the stored specification and the lifted columns have one place where they are kept in step rather than two. It MUST NOT discard the product's recorded match decisions: a changed price target says nothing about whether an offer is the product.

#### Scenario: Threshold amount changed

- **WHEN** the user changes a product's target from 480 € to 450 €
- **THEN** the stored threshold amount is 450 €
- **AND** the displayed delta is recomputed against the new target

#### Scenario: Threshold scope changed

- **WHEN** the user switches a threshold from total to per-item
- **THEN** the stored scope is per-item
- **AND** every surface showing that product's price updates its unit label accordingly

#### Scenario: Threshold removed

- **WHEN** the user removes a product's threshold
- **THEN** the product remains tracked
- **AND** no delta or target-reached state is shown for it

#### Scenario: Invalid threshold rejected

- **WHEN** the user submits a threshold amount that is zero, negative, or not a number
- **THEN** the change is rejected with a message naming the field
- **AND** the stored threshold is unchanged

#### Scenario: Threshold edit keeps recorded decisions

- **WHEN** only the price threshold is changed
- **THEN** the product's recorded match decisions are unchanged

### Requirement: Specification and lifted columns never disagree

The system SHALL write the stored specification and the columns derived from it in a single atomic operation, so that the two can never describe different thresholds.

The specification is the source of truth; the lifted columns exist only for querying. A failure at any point MUST leave both unchanged rather than one updated and the other stale.

This holds for every write that touches the specification, not only for a threshold edit. An edit that changes other fields still rewrites the whole stored document, so it MUST carry the lifted columns with it in the same operation.

#### Scenario: Threshold change updates both representations

- **WHEN** a threshold is changed
- **THEN** the stored specification and the lifted threshold columns both reflect the new value

#### Scenario: Failed write leaves both untouched

- **WHEN** a threshold change fails partway through
- **THEN** neither the stored specification nor the lifted columns are modified

#### Scenario: Amending preserves the rest of the specification

- **WHEN** only the threshold is changed
- **THEN** every other field of the stored specification is byte-for-byte unchanged

#### Scenario: A non-threshold edit keeps the lifted columns correct

- **WHEN** a field other than the threshold is edited
- **THEN** the lifted threshold columns still agree with the stored specification afterwards

### Requirement: Matching rules are amended, never reconstructed

The system SHALL amend a product's matching rules on an existing specification, preserving every field the amendment does not concern.

This is the rule that already governs threshold edits, extended to every other place a specification is written from a partial view of it — a review answer, and now an editing form. A review answer knows about a token in a title; it knows nothing about the product's search queries, attribute maps, brand allowlist or threshold. A form knows only the fields it draws. Building a specification from what either of them knows would drop the rest — and the result would still validate, because they all have defaults, so the product would keep running while matching different things and nothing would report an error.

Adding a rule the specification already carries MUST be a no-op rather than a duplicate: the filter would check it twice for the same result, and a later reversal would remove only one of the copies.

#### Scenario: Rule added to an existing specification

- **WHEN** a matching rule is added by a review answer
- **THEN** the stored specification contains the new rule

#### Scenario: Unrelated fields preserved

- **WHEN** a matching rule is added to a specification carrying search queries, attribute maps, a brand allowlist and a threshold
- **THEN** all of them are unchanged afterwards

#### Scenario: Duplicate rule does not accumulate

- **WHEN** a rule that the specification already contains is added again
- **THEN** the specification is not left holding the same rule twice

#### Scenario: Rule removed on reversal

- **WHEN** a rule added by an answer is withdrawn
- **THEN** it is removed from the stored specification and the remaining rules are unchanged

#### Scenario: Blank rule ignored

- **WHEN** an empty or whitespace-only rule is submitted
- **THEN** the specification is unchanged

#### Scenario: An edit does not reconstruct either

- **WHEN** a specification is edited through a form showing a subset of its fields
- **THEN** the fields the form does not show are unchanged

### Requirement: Every write validates before storage

The system SHALL validate a specification against the schema before persisting it, and MUST reject an invalid result rather than storing it.

A rejection MUST identify the offending field. The system MUST NOT store a specification that its own reader would refuse to load.

#### Scenario: Valid amendment stored

- **WHEN** a valid threshold amendment is submitted
- **THEN** the resulting specification passes validation and is stored

#### Scenario: Amendment producing an invalid specification rejected

- **WHEN** an amendment would produce a specification the schema rejects
- **THEN** nothing is written
- **AND** the reported error identifies the offending field

#### Scenario: Stored result is readable

- **WHEN** any write completes
- **THEN** reading the stored specification back succeeds

### Requirement: Alerting can be disabled independently of tracking

The system SHALL let the user switch alerting off for a product while it continues collecting price history.

Tracking and alerting are separate concerns: a user may want to watch a price develop without being notified. Disabling alerting MUST NOT pause tracking, and pausing tracking MUST suppress alerts regardless of the alerting switch.

#### Scenario: Alerting disabled while tracking continues

- **WHEN** the user disables alerting for an active product
- **THEN** the product remains active and keeps recording price points
- **AND** no alert is produced for it

#### Scenario: Paused product produces no alerts

- **WHEN** a product is paused while alerting is enabled
- **THEN** no alert is produced for it

### Requirement: Mutations execute on the server

The system SHALL perform every mutation in server-side code. Client components MUST NOT hold a database connection or construct database statements.

A control that triggers a mutation MUST pass only the identifiers and values needed, never a database handle or a query.

#### Scenario: Mutation triggered from an interactive control

- **WHEN** the user activates a control that changes a product
- **THEN** the change is executed on the server
- **AND** the client component passes only the product identifier and the new values

#### Scenario: Screens reflect the change without a manual reload

- **WHEN** a mutation completes
- **THEN** the affected screens show the new state without the user reloading the page
