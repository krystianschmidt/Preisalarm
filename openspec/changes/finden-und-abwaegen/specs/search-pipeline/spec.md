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

### Requirement: What a title leaves open is looked up before anybody is asked

The system SHALL open the page of an offer whose title leaves open whether it fits, and judge it again by what stands there, before it asks the user.

A search engine shows shortened titles, and what is missing mostly stands right below them: in the shop's own title, among the facts, in the description. Every page takes a search. It MUST therefore be opened only for a doubt it can settle, the cheapest offer first, ten per product and run at most, and once: what it says is kept with the offer for as long as that is called the same. Several shops on one page cost one search.

A fact counts for an offer only where the page names one value. Where it offers a choice, the shop's own title has to say which, and otherwise the doubt remains.

What is planned until the searches are filled up again MUST go first, and a planned run MUST leave the later ones their share of the rest. The user can switch all of this off.

A page that does not answer is a failure like any other. The user is asked then, and the next run tries again.

#### Scenario: It stands on the page

- **WHEN** 12 GB are asked for, a title names no size, and the page says 12 GB
- **THEN** the offer matches and nothing is asked

#### Scenario: The page says something else

- **WHEN** the page says 8 GB
- **THEN** the offer is rejected, and its reason stands beside it

#### Scenario: The page does not say it either

- **WHEN** neither the title nor the page names a size
- **THEN** the user is asked, the question says that the page was looked at, and the next run does not open it again

#### Scenario: Both are sold there

- **WHEN** the page offers 8 and 12 GB and the shop's title names neither
- **THEN** the user is asked

#### Scenario: Searches are short

- **WHEN** twenty searches are left and twenty are planned until they are filled up
- **THEN** no page is opened, and the user is asked

### Requirement: The cheapest offer is checked before its price counts

The system SHALL open the page of the cheapest offer that fits, where only the assistant's reading of its title speaks for it, and MUST judge it again by what stands there before its price is recorded.

The cheapest price is the one somebody goes by. It stands on the start page, in the chart and in the message. It is also where mistakes gather, because something else under the same name costs less. Where the page gives one away, the next cheapest is checked, three in one run at most.

An offer the user has confirmed MUST NOT be checked, and neither MUST one that the rules alone have judged: they found what they ask for, and nobody would read the page.

#### Scenario: Something else than the title promised

- **WHEN** the cheapest title says 12 GB and its page says 8 GB
- **THEN** it is rejected, the next cheapest is checked, and that one is announced

#### Scenario: Confirmed by the user

- **WHEN** the cheapest offer is one the user has confirmed
- **THEN** no page is opened for it

#### Scenario: The assistant is off

- **WHEN** only the rules decide
- **THEN** no page is opened for the cheapest offer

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
