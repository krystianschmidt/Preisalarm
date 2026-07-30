# review-queue

## Purpose

Presenting the questions the pipeline raises and letting the user answer them. Covers what a question shows, what answers are possible, what each answer causes, which questions are not answerable per offer at all, how an answer stops the question returning, and how an answer is taken back.

This capability is what makes "on doubt, ask — never decide silently" survivable. The asking side was built first: the pipeline classifies an ambiguous offer as `uncertain` and records a question. Nothing could answer it, so the queue only grew, while the dashboard reported "Prüfung nötig" and linked to a screen that could resolve nothing.

Two properties carry the weight. An uncertain offer deliberately records **no price point**, so a confirmation has to record the measurement the user just validated — otherwise answering consumes attention and produces nothing. And an answer has to **stop the question returning**; deduplication against open questions alone stops working the moment answering is possible, and a queue that regenerates itself is abandoned.

## Requirements

### Requirement: Outstanding questions are shown with what is needed to answer them

The system SHALL present every open review item with the product it belongs to, the candidate offer as the merchant published it, and the reason the classification could not decide.

A question the user cannot evaluate is worse than no question: it converts an automated uncertainty into a manual one. The offer title MUST be shown unaltered, because the title is the evidence the decision rests on.

The price MUST be shown as the merchant stated it, and MUST NOT be presented as a comparison value or a delta against the target. The unit of an offer in the queue is frequently the very thing in doubt, and a per-unit figure derived from an unresolved unit would be an invented number.

#### Scenario: Open question displayed

- **WHEN** an open review item exists
- **THEN** it is shown with its product, the offer title, the merchant and the reason

#### Scenario: Price shown as published

- **WHEN** a candidate offer's price is displayed
- **THEN** it is the price the merchant stated, without a per-unit conversion or a comparison against the threshold

#### Scenario: Resolved questions are not shown

- **WHEN** a review item has been answered
- **THEN** it no longer appears among the outstanding questions

#### Scenario: Nothing to review

- **WHEN** no review item is open
- **THEN** the screen states that everything has been checked rather than showing an empty list

#### Scenario: One unreadable question does not hide the others

- **WHEN** a stored candidate cannot be read
- **THEN** the remaining questions are still listed

### Requirement: Confirming an offer records the price that was withheld

The system SHALL, when the user confirms that a candidate matches, record a price point for it and register it as an accepted match.

This is the entire point of answering. The pipeline deliberately writes no price point for an uncertain offer, so an answer that only flipped a status flag would discard the measurement the user just validated — the queue would consume attention and produce nothing.

Confirming MUST require the price unit to be established: either the resolution succeeded and only another rule was in doubt, or the user supplied the missing unit. A price point whose unit is unknown MUST NOT be written, because its value cannot be compared against anything.

A unit the classification already resolved MUST take precedence over one supplied with the answer, so a stray input cannot silently reinterpret an offer whose unit was never in question.

#### Scenario: Confirmed offer enters the price history

- **WHEN** the user confirms a candidate whose unit is established
- **THEN** a price point is recorded for that product and the offer is registered as an accepted match

#### Scenario: Confirmation requires a resolvable unit

- **WHEN** the user confirms a candidate whose price unit is still unknown
- **THEN** no price point is written until the unit is supplied

#### Scenario: Supplied unit is used

- **WHEN** the user states how many items the candidate's price covers
- **THEN** the recorded price point uses that count as its bundle count

#### Scenario: Resolved unit wins over a supplied one

- **WHEN** a candidate whose unit was resolved is confirmed with a different count
- **THEN** the recorded price point uses the resolved count

### Requirement: An answer is recorded, not merely a status change

The system SHALL store which decision was made, when, and against which classification reason.

An open-or-resolved flag cannot distinguish a confirmation from a rejection, and that difference is exactly what a later run needs in order not to ask again. Storing only prose has already failed once in this codebase, where a fixed reason string stood in for the real one and nothing detected it.

#### Scenario: Decision recorded

- **WHEN** a review item is answered
- **THEN** the stored item carries the decision, the time it was made, and the reason it answered

#### Scenario: Confirmation distinguishable from rejection

- **WHEN** two review items are answered, one confirmed and one rejected
- **THEN** the two are distinguishable from the stored record alone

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

### Requirement: An answer that generalises amends the specification

The system SHALL offer to turn an answer into a matching rule where the answer's basis applies beyond the single offer, and MUST amend the stored specification rather than reconstruct it.

Suppressing one offer's question stops one question. Amending the specification stops the class of question, which is what the concept means by the review queue teaching the deterministic filter. Without it every similar offer from every merchant asks separately.

Amendment MUST preserve the parts of the specification the answer does not concern — search queries, attribute maps and the threshold all have defaults, so a specification rebuilt from an answer would validate while quietly matching different things.

The option MUST NOT be offered where no rule can be derived. A rule drawn from something absent from the offer title would match nothing and silently reject everything.

#### Scenario: Rule learned from an answer

- **WHEN** the user chooses to apply an answer to similar offers
- **THEN** the product's matching rules are amended so the filter decides such offers without asking

#### Scenario: Untouched parts survive the amendment

- **WHEN** a specification is amended by a review answer
- **THEN** its search queries, attribute maps and threshold are unchanged

#### Scenario: Amendment is optional

- **WHEN** the user answers without choosing to generalise
- **THEN** only that offer is decided and the specification is unchanged

#### Scenario: Nothing to generalise

- **WHEN** an answer's basis does not appear in the offer title
- **THEN** generalising is not offered for that question

#### Scenario: History is not recomputed

- **WHEN** a new matching rule is learned
- **THEN** existing price points are left as recorded, because history records what was measured rather than what current rules make of it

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

### Requirement: Answering does not send an alert

The system SHALL NOT send a price alert as a direct consequence of a review answer; the next scheduled run evaluates the resulting price point.

Three reasons, any one sufficient: the user is looking at the price on screen, so pushing it to their phone announces what they just read; a delivered notification cannot be withdrawn, which would make the answer irreversible; and a second path into alerting would be a second place the deduplication rule has to be correct.

#### Scenario: Confirmation does not notify

- **WHEN** the user confirms an offer whose price meets the threshold
- **THEN** no notification is sent at that moment

#### Scenario: The next run evaluates it

- **WHEN** a scheduled run follows a confirmation that met the threshold
- **THEN** the alerting rules are evaluated over the price history including that point

### Requirement: An answer can be taken back

The system SHALL allow an answer to be reversed, undoing everything that answer caused.

Reversal is safe precisely because answering sends no notification. It MUST restore the question to open and remove what the answer wrote — the price point, the match decision, and any matching rule the answer added. A partial reversal is worse than none: a specification left holding a learned rule would keep auto-deciding offers on the strength of an answer the user has withdrawn.

Reversal MUST stay available for as long as the answer stands, not only in the moment after it was given. A rejected offer appears on no other screen — it has no price point, and the product's offer table is built from price points — so an expiring undo would leave a permanent decision with no way to reach it.

#### Scenario: Reversal restores the question

- **WHEN** an answer is taken back
- **THEN** the review item is open again

#### Scenario: Answered questions remain reachable

- **WHEN** a review item was answered at some earlier time
- **THEN** it is still listed with its decision, and can be reversed from there

#### Scenario: Reversal removes what the answer wrote

- **WHEN** a confirmation that recorded a price point is taken back
- **THEN** that price point is no longer part of the product's history

#### Scenario: Reversal removes a learned rule

- **WHEN** an answer that amended the specification is taken back
- **THEN** the added matching rule is removed from the specification

#### Scenario: Reversal restores the undecided state

- **WHEN** an answer is taken back
- **THEN** the offer carries no decision, and a later run classifies it afresh

### Requirement: Answering is atomic

The system SHALL apply an answer's effects as one unit, so that no answer is ever half-applied.

A confirmation can write a price point, register a match and amend a specification. Applied separately, a failure between them leaves a specification teaching the filter a rule while the price it was learned from is missing, and nothing on any screen indicates it.

The same applies to reversal, and for the sharper reason: a reversal that reopened the question but left the learned rule in place would keep deciding offers on grounds the user withdrew, visible only as offers that stopped appearing.

#### Scenario: Failure leaves nothing behind

- **WHEN** any part of applying an answer fails
- **THEN** none of its effects are persisted and the item stays open

#### Scenario: Answer reported rather than thrown

- **WHEN** an answer cannot be applied
- **THEN** the failure is reported to the user rather than surfacing as an action that silently did nothing

#### Scenario: The same question cannot be answered twice

- **WHEN** an answer is submitted for a question that is already resolved
- **THEN** it is refused and nothing further is written
