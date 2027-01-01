## ADDED Requirements

### Requirement: An answer outlives an edit

The system SHALL NOT ask again about an offer the user has answered, and MUST keep the answers when the specification changes.

A queue that refills itself is abandoned. The decision is about the offer: „this is not my product“ answers every later question about it. A yes settles what the user was shown. Something nobody has seen yet, such as a quantity the title has stopped stating, may be asked about once more.

#### Scenario: Rejected offer is not asked about again

- **WHEN** a rejected offer is found again
- **THEN** no question is created

#### Scenario: Confirmed offer is not asked about again

- **WHEN** a confirmed offer is found again with the same doubt
- **THEN** no question is created

#### Scenario: The specification changes

- **WHEN** the user changes the rules of a product after answering questions about its offers
- **THEN** the answers still stand and none of those questions returns

### Requirement: An answer can become a rule

The system SHALL offer to make the word a question was about a required term, where the title contains it, and MUST amend the stored specification rather than rebuild it.

One answer settles one offer, a rule settles every offer like it. Nothing else of the specification MUST change, and the choice is the user's. Where no rule can be drawn from the title, none is offered: a term that occurs in no title would reject everything.

The rule applies like any other, at once and to earlier measurements.

#### Scenario: Rule learned from an answer

- **WHEN** the user confirms an offer and chooses to apply the answer to others like it
- **THEN** the word is a required term, and offers containing it are decided without asking

#### Scenario: Only this offer

- **WHEN** the user answers without that choice
- **THEN** the specification is unchanged

#### Scenario: Nothing to learn

- **WHEN** the word in question does not occur in the offer's title
- **THEN** no rule is offered

#### Scenario: Taken back

- **WHEN** an answer that added a rule is taken back
- **THEN** the rule is removed, unless it had been there before

### Requirement: A product described too loosely asks once

The system SHALL present the doubt „nothing tells products apart“ as one entry per product, and MUST offer to describe the product more closely.

Nothing about a single offer can settle it: the next one is just as undecidable. The entry MUST lead to the page on which the product is edited, and MUST name the offers it is about, so that a misjudged one remains visible.

When the specification tells products apart, or the assistant has read the titles, the entry disappears. It was never a question about those offers, so nothing is listed as answered.

#### Scenario: One entry for many offers

- **WHEN** ten offers of a product are undecided because its specification asks for nothing in particular
- **THEN** the screen shows one entry for the product, with the offers under it

#### Scenario: Described more closely

- **WHEN** the user adds a required word, a brand that must match or a measure
- **THEN** the entry is gone as soon as that is saved

#### Scenario: Still too loose

- **WHEN** only the title or the target is changed
- **THEN** the entry remains

### Requirement: A question nobody needs answered any more disappears

The system SHALL remove an open question once a rule decides about its offer or a search that was answered no longer brings it.

Whoever works through the queue spends attention on each entry. One about an offer that is gone, or that a new rule has turned away, is not worth any.

#### Scenario: The offer is gone

- **WHEN** the next answered search no longer brings the offer in question
- **THEN** the question is gone

#### Scenario: The search failed

- **WHEN** the next search of that source fails
- **THEN** the question stays

### Requirement: Nobody is asked about what is far too dear

The system SHALL NOT ask about an unclear offer that costs more than one and a half times the target, whatever it covers. It is listed among what was sorted out, with its doubt and the action that takes it in.

The answer would change nothing, and in the first real run half of the questions were of this kind. The margin above the target lets the answer be there before the price is. A question about the specification itself MUST be asked at any price.

#### Scenario: Unclear and dear

- **WHEN** the target is 120 € and an offer at 250 € leaves open whether it fits
- **THEN** it raises no question and is listed as unclear and far above the target

#### Scenario: The price comes down

- **WHEN** that offer is found again at 170 €
- **THEN** it is asked about

#### Scenario: The set may be cheaper than the piece

- **WHEN** the target is set per piece and a title does not say how many pieces the price covers
- **THEN** the offer is asked about, whatever it costs as a whole

### Requirement: What is asked can be looked up instead

The system SHALL offer, above the open questions of a product, to open the pages of their offers. It MUST say beforehand how many searches that takes, and afterwards how many questions it has settled and how many remain.

Only pages nobody has looked at yet are opened, and no message is sent: whoever asks for this is looking at the offers. Where none is left to open, it MUST NOT be offered. What opens a page at the search provider runs out after a while. Such a page MUST be reported as gone, and offered again only after a search has brought a new way to it.

A question MUST show what was found out: the shop's own title where it is another one, that the page was opened, and what that says about each attribute asked for.

#### Scenario: Nine questions on seven pages

- **WHEN** nine questions are open about offers that stand on seven pages
- **THEN** looking them up is offered for seven searches

#### Scenario: All of them settled

- **WHEN** the last question about a product was settled this way
- **THEN** the screen still says what came of it, for a quarter of an hour

#### Scenario: Looked at in vain

- **WHEN** a page says nothing about what is asked
- **THEN** the question stays, says so, and looking it up is not offered again

#### Scenario: The page is gone

- **WHEN** the provider has nothing to show for a page any more
- **THEN** the screen says so, and it is not offered again before the next search

### Requirement: Several questions can be rejected at once

The system SHALL let the user reject every open question of a product in one step, and MUST be able to take that back in one step.

It MUST cover the offers shown and no others: a question that arrived in the meantime was on no screen. There is no such step for confirming, because a yes writes prices into the history and may need a quantity.

#### Scenario: All of a product

- **WHEN** seven questions of a product are shown and the user rejects all of them
- **THEN** exactly these seven are answered, and one action restores them

#### Scenario: One arrives meanwhile

- **WHEN** a run adds an eighth question before the user presses the button
- **THEN** the eighth stays open

## REMOVED Requirements

### Requirement: An answered question does not come back

**Reason**: It held only as long as the specification stayed the same, and every edit asked all questions again.
**Migration**: None. Replaced by „An answer outlives an edit“.

### Requirement: An answer that generalises amends the specification

**Reason**: It ruled that earlier price points stay as recorded when a rule is learned. A rule now applies to them as well and lets go of them when it is taken back.
**Migration**: None. Replaced by „An answer can become a rule“.

### Requirement: A question about the specification is not asked per offer

**Reason**: It recorded an edit as the answer. The question follows from the specification now and disappears with its cause, so there is nothing to record.
**Migration**: Entries recorded earlier stay in the answered list.
