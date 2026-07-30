## MODIFIED Requirements

### Requirement: A question about the specification is not asked per offer

The system SHALL present an uncertainty caused by an under-specified product as a single question about that product, not as one question per candidate offer.

An offer is judged uncertain as `not-discriminating` when the specification lacks the attributes or brand constraint needed to decide anything. Nothing about the individual offer can resolve that: confirming one leaves the next offer equally undecidable, so a per-offer verdict would be an endless treadmill that never improves the product.

The action offered MUST be editing the specification, and the screen MUST say that this is what is required. It MUST lead to a surface on which the missing constraints can actually be supplied. An action that leads only to fields unrelated to the question — a price target, a pause switch — leaves the question permanently unanswerable, and the count of outstanding reviews stops meaning "something needs you" and starts meaning "something is stuck".

The affected offers MUST still be listed, so a misclassified reason remains visible rather than disappearing into a product-level message.

#### Scenario: Under-specified product asks once

- **WHEN** several offers of one product are uncertain because the specification does not discriminate
- **THEN** the screen presents one question for that product rather than one per offer

#### Scenario: No per-offer verdict offered

- **WHEN** a question stems from an under-specified product
- **THEN** the screen offers editing the specification and does not offer confirming or rejecting the individual offer

#### Scenario: The offered action can settle the question

- **WHEN** the user follows the action offered for a specification question
- **THEN** they reach a surface on which the missing required attributes or brand allowlist can be supplied

#### Scenario: Affected offers stay visible

- **WHEN** offers are folded into a specification question
- **THEN** they are listed under it

#### Scenario: Grouped per product

- **WHEN** two different products each have offers that do not discriminate
- **THEN** each product gets its own question

#### Scenario: Amended specification clears the question

- **WHEN** the product's specification is amended so that it discriminates
- **THEN** the outstanding question for that product is no longer open
- **AND** it appears in the answered list as settled by amending the specification

#### Scenario: An amendment that does not discriminate leaves it open

- **WHEN** the product's specification is amended without supplying required attributes or a brand allowlist
- **THEN** the outstanding question for that product stays open

### Requirement: An answered question does not come back

The system SHALL NOT ask again about an offer the user has already decided.

Deduplication that spans only open items is sufficient while nothing can be resolved, and useless the moment answering is possible: a resolved item leaves no open item, the next run finds none, and the same question returns the following day. A queue that regenerates itself is abandoned, which costs more than never having built it.

The decision is about the **offer**, not about the reason that prompted the question. A user who said "this is not my product" has answered every future question about it, and re-asking because a different rule now finds it ambiguous would look like the system ignored them.

This holds **for as long as the specification the decision was made under is in force**. A decision answers "is this offer this product", and the specification is what that question means. When the specification's matching fields change, the earlier answers are answers to a question no longer being asked, and the offers go back to the filter — which decides most of them without asking anybody. Retaining them is worse in both directions: kept acceptances make a sharpened specification inert, and kept rejections permanently hide offers a loosened one was meant to admit. Neither failure produces an error.

#### Scenario: Rejected offer is not re-asked

- **WHEN** a rejected offer is encountered again
- **THEN** no new review item is created

#### Scenario: Confirmed offer is not re-asked

- **WHEN** a confirmed offer is encountered again
- **THEN** no new review item is created

#### Scenario: Closing a question is not answering it

- **WHEN** a review item was closed without a decision being recorded against the offer
- **THEN** the offer may be asked about again, because it remains undecided

#### Scenario: A changed specification asks again

- **WHEN** the product's specification changes in a field the filter reads and a previously decided offer appears in a later run
- **THEN** it is classified again under the new specification rather than carried forward on the old answer

#### Scenario: Re-classification does not mean re-asking

- **WHEN** a previously decided offer is classified again and the new specification decides it
- **THEN** no review item is created and the decision is recorded without asking
