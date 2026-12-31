## MODIFIED Requirements

### Requirement: Outstanding questions are shown with what is needed to answer them

The system SHALL present every open review item with the product it belongs to, the candidate offer as the merchant published it, and the reason the classification could not decide.

A question the user cannot evaluate is worse than no question: it converts an automated uncertainty into a manual one. The offer title MUST be shown unaltered, because the title is the evidence the decision rests on.

Beside it the screen SHALL set what the specification wants against what the offer says. That comparison MUST ask the matchers the filter asks. A search of its own is a second opinion that disagrees with the first: a title saying `205/55R16` passed the filter and was marked here as not stating the size. What the offer does not say MUST be marked, because that is what to look for in the shop.

The price MUST be shown as the merchant stated it, and MUST NOT be presented as a comparison value or a delta against the target. The unit of an offer in the queue is frequently the very thing in doubt, and a per-unit figure derived from an unresolved unit would be an invented number.

#### Scenario: Open question displayed

- **WHEN** an open review item exists
- **THEN** it is shown with its product, the offer title, the merchant and the reason

#### Scenario: Comparison agrees with the filter

- **WHEN** the specification requires the size `205/55 R16` and the offer title says `205/55R16`
- **THEN** the comparison shows the size as found

#### Scenario: What the offer leaves out is marked

- **WHEN** the offer title does not state a required attribute
- **THEN** the comparison marks that attribute as not stated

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

The price point MUST carry the moment at which the run read the price, not the moment of the answer. It then stands beside the other offers of its run. Stamped with the answer, a question settled a week late becomes today's price.

Confirming MUST require the price unit to be established: either the resolution succeeded and only another rule was in doubt, or the user supplied the missing unit. A price point whose unit is unknown MUST NOT be written, because its value cannot be compared against anything.

A unit the classification already resolved MUST take precedence over one supplied with the answer, so a stray input cannot silently reinterpret an offer whose unit was never in question.

#### Scenario: Confirmed offer enters the price history

- **WHEN** the user confirms a candidate whose unit is established
- **THEN** a price point is recorded for that product and the offer is registered as an accepted match

#### Scenario: Question answered a week late

- **WHEN** the user confirms on Friday an offer that Monday's run asked about
- **THEN** its price point is dated Monday
- **AND** the best current price is still that of the latest run

#### Scenario: Confirmation requires a resolvable unit

- **WHEN** the user confirms a candidate whose price unit is still unknown
- **THEN** no price point is written until the unit is supplied

#### Scenario: Supplied unit is used

- **WHEN** the user states how many items the candidate's price covers
- **THEN** the recorded price point uses that count as its bundle count

#### Scenario: Resolved unit wins over a supplied one

- **WHEN** a candidate whose unit was resolved is confirmed with a different count
- **THEN** the recorded price point uses the resolved count

### Requirement: An answer that generalises amends the specification

The system SHALL offer to turn an answer into a matching rule where the answer's basis applies beyond the single offer, and MUST amend the stored specification rather than reconstruct it.

Suppressing one offer's question stops one question. Amending the specification stops the class of question, which is what the concept means by the review queue teaching the deterministic filter. Without it every similar offer from every merchant asks separately.

The rule is the value of the attribute the question was about, and no other word of the title: learning anything else puts a rule into the specification the user never agreed to. It MUST be derived from the stored question and never from what the browser sends. The rule MUST have the effect that was promised: the next offer whose title names the value is decided without asking, and one that lacks it is turned away.

Amendment MUST preserve the parts of the specification the answer does not concern — search queries, attribute maps and the threshold all have defaults, so a specification rebuilt from an answer would validate while quietly matching different things.

The option MUST NOT be offered where no rule can be derived. A rule drawn from something absent from the offer title would match nothing and silently reject everything.

#### Scenario: Rule learned from an answer

- **WHEN** the user chooses to apply an answer to similar offers
- **THEN** the product's matching rules are amended so the filter decides such offers without asking

#### Scenario: The question does not return with the next offer

- **WHEN** a rule was learned from a question about an attribute no matcher can check, and another offer names the same value
- **THEN** that offer is accepted without a question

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

### Requirement: An answer can be taken back

The system SHALL allow an answer to be reversed, undoing everything that answer caused and nothing else.

Reversal is safe precisely because answering sends no notification. It MUST restore the question to open and take out what the answer put in — the price point, the match decision, and any matching rule the answer added. A partial reversal is worse than none: a specification left holding a learned rule would keep auto-deciding offers on the strength of an answer the user has withdrawn.

A rule the specification already had before the answer MUST stay. It was not the answer's doing.

Where a later run has announced the price point, the measurement MUST be marked as withdrawn instead of deleted. The record of an alert cannot exist without the measurement it announced, and the notification was sent.

A question settled by amending the specification has no answer to take back. It MUST be shown as settled that way, without a reversal, because reopening it would ask about a specification that no longer raises it.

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

#### Scenario: Reversal after an alert

- **WHEN** a confirmation is taken back after a run announced its price point
- **THEN** the alert is still listed with what it announced
- **AND** the measurement counts towards no figure any more

#### Scenario: Reversal removes a learned rule

- **WHEN** an answer that amended the specification is taken back
- **THEN** the added matching rule is removed from the specification

#### Scenario: A rule that was there before stays

- **WHEN** an answer is taken back whose rule the specification already contained when it was given
- **THEN** the specification still contains that rule

#### Scenario: Settled by an amendment

- **WHEN** a question was settled by amending the specification
- **THEN** the answered list shows it without offering to take it back

#### Scenario: Reversal restores the undecided state

- **WHEN** an answer is taken back
- **THEN** the offer carries no decision, and a later run classifies it afresh
