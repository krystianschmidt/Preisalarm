## ADDED Requirements

### Requirement: Every offer found stays on record with what became of it

The system SHALL keep every offer a search brings, together with one verdict: it matches, it is listed without a price, it is in question, it was rejected, or the user excluded it. A rejection and a question MUST carry the rule behind them and the reason as the user reads it.

A current match MUST give one price point per run, and a question one review item and no price point. Nothing else enters the history.

**One outcome per offer, not per occurrence.** Several queries and sources return the same offer. It is one measurement, and a skipped repeat MUST be counted in the run's summary: a rule that quietly drops writes cannot be told from one that never fires. An offer is the listing of one merchant. Two merchants may share a page, and the second may be the cheaper one.

The rule that turned an offer away MUST also reach the run's own record. It tells a product whose offers are all refused from one nobody sells.

An offer that a source no longer brings, although it answered, is no longer current. One that was never measured and has been gone for sixty days is forgotten.

#### Scenario: Matching offer recorded

- **WHEN** an offer matches
- **THEN** one price point is written for it, with its shipping where that is known

#### Scenario: The same offer from two queries is measured once

- **WHEN** two of a product's queries return the same offer in one run
- **THEN** exactly one price point exists for it, and the summary counts one repeat

#### Scenario: Two merchants on one page

- **WHEN** one run returns two offers with the same address from different merchants
- **THEN** each of them is measured

#### Scenario: Rejected offer

- **WHEN** a rule rejects an offer
- **THEN** it stays on record with the rule and the reason, and neither a price point nor a question is created

#### Scenario: Offer in question

- **WHEN** nobody can decide about an offer
- **THEN** one review item is created with the reason, and no price point

#### Scenario: An offer without an address

- **WHEN** the same offer without an address is returned by two queries in one run
- **THEN** it is recognised by merchant and title and measured once

#### Scenario: A source that failed

- **WHEN** the search of a source fails
- **THEN** the offers it brought earlier stay current

#### Scenario: The rejecting rule reaches the run's record

- **WHEN** an offer is rejected during a run
- **THEN** the run's tally for that product counts the rule

### Requirement: An answer settles what was held against the offer when it was given

The system SHALL store with a user's yes which objections it set aside, and MUST let a later objection of another kind count.

A yes covers what the user saw. If the offer turns used the day after, or a rule is added, nobody has agreed to that yet. That is also why no edit has to discard answers any more: what they do not cover is judged by the rules as they are now.

A no MUST stand until the user takes it back, whatever the specification says by then. The offer stays listed among the sorted-out ones, with the way back beside it.

A count the user supplied MUST be used as long as the title states none. Where it states one, the title is the better witness: it describes this price, the answer described an earlier one.

An answer from before objections were recorded settles every doubt and no rejection.

#### Scenario: Confirmed offer keeps producing price points

- **WHEN** an offer the user confirmed is found again
- **THEN** a price point is recorded for it and nothing is asked

#### Scenario: Something new is held against it

- **WHEN** a confirmed offer is found again and is now used, where a new one is wanted
- **THEN** it is rejected for its condition

#### Scenario: Rejected offer produces nothing

- **WHEN** an offer the user rejected is found again
- **THEN** neither a price point nor a question is created for it

#### Scenario: Supplied count is used again

- **WHEN** a confirmed offer whose quantity the user supplied is found again with the same title
- **THEN** its price point uses that count

#### Scenario: The title says more by now

- **WHEN** the title of that offer states a quantity in the meantime
- **THEN** the count in the title is used

### Requirement: A changed rule applies at once and to the past

The system SHALL judge every offer and every measurement of a product again as soon as its specification, an answer or an excluded model changes, and MUST NOT search for that. It SHALL do the same for every product that is still watched when the worker starts, because a new version may have other rules.

Each measurement MUST be judged by its own title, price and condition, not by what stands behind the address today. One that no longer fits MUST be taken out of every figure without being deleted, and MUST come back when the rule is taken back. What the user withdrew stays withdrawn. A measurement from before titles or quantities were recorded cannot be judged and is left alone.

The open questions follow: one that has found its answer disappears, and a new doubt is asked.

#### Scenario: A rule added today

- **WHEN** a word is excluded that occurs in titles measured last week
- **THEN** those measurements no longer count, and the lowest price and the chart change at once

#### Scenario: A new version knows better

- **WHEN** the worker starts with a rule the version before did not have
- **THEN** what that rule turns away no longer counts, before anything is searched

#### Scenario: The rule is taken back

- **WHEN** that word is removed from the rules again
- **THEN** the measurements count again

#### Scenario: A loosened rule

- **WHEN** a rule is removed that had rejected offers which are still current
- **THEN** they appear among the matching ones without a search, measured at the time they were seen

#### Scenario: The user's own correction

- **WHEN** the user has withdrawn a measurement and a rule changes afterwards
- **THEN** it stays withdrawn, with the reason the user gave

## REMOVED Requirements

### Requirement: Each verdict has exactly one destination

**Reason**: A rejected offer was thrown away. So nobody could see what was sorted out, and a changed rule needed another search to have any effect.
**Migration**: Offers are on record from the first search after the update. Earlier price points and answers stay as they are.

### Requirement: The same question is not asked twice

**Reason**: Replaced by „An answer settles what was held against the offer when it was given“, which says what an answer covers.
**Migration**: Earlier answers keep settling the doubts they were given for.

### Requirement: A decided offer keeps its decision on later runs

**Reason**: A decision was bound to the specification it was made under and was discarded with every edit. It is bound to the objections now.
**Migration**: None.
