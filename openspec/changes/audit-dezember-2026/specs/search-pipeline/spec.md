## MODIFIED Requirements

### Requirement: Each verdict has exactly one destination

The system SHALL route every classified offer to a single outcome: an accepted offer becomes a price point and a match, a rejected offer is discarded, and an uncertain offer becomes a review item.

An uncertain offer MUST NOT be silently discarded. It is the case the system exists to surface, and dropping it would make the review queue permanently empty while the tool quietly ignored ambiguous results.

**One outcome per offer, not per occurrence.** A product's specification carries several search queries, and a well-ranked offer comes back from more than one of them. The same offer seen twice in one run is one measurement, so it MUST produce one price point — the second occurrence is a repeat of the search result, not a repeat of the observation.

An offer is the listing of one merchant. An address may name a product page that several merchants share, so the merchant MUST be part of what identifies an offer within a run. Identified by the address alone, the second and possibly cheaper price would be dropped as a repeat of the first.

A skipped repeat MUST be reported. A rule that quietly drops writes is indistinguishable from a rule that never fires, and this defect survived ten changes precisely because nothing said it was happening.

Discarding a rejected offer is correct, but **the rule that rejected it MUST NOT be discarded with it**. That rule is the only evidence distinguishing a product whose offers are all being turned away from one nobody is selling. The classification already carries a structured reason; it MUST reach whatever records the run's outcome rather than ending in the branch that dropped the offer. Reaching that record MUST NOT cause anything to be written for the offer itself — the destination stays "nowhere", and only the tally changes.

#### Scenario: Accepted offer recorded

- **WHEN** an offer is classified as accepted
- **THEN** a price point is written and the match is recorded for that product and offer

#### Scenario: The same offer from two queries is measured once

- **WHEN** two of a product's queries return the same offer in one run
- **THEN** exactly one price point exists for it

#### Scenario: Two merchants on one product page

- **WHEN** one run returns two offers with the same address from different merchants at different prices
- **THEN** each merchant's price is recorded
- **AND** the page they share is recorded as one match

#### Scenario: Repeats are visible

- **WHEN** a run skips an offer it has already recorded
- **THEN** the run summary says how many it skipped

#### Scenario: Different offers are unaffected

- **WHEN** two different offers are returned in one run
- **THEN** each produces its own price point

#### Scenario: Rejected offer discarded

- **WHEN** an offer is classified as rejected
- **THEN** no price point, match or review item is created for it

#### Scenario: Uncertain offer becomes a question

- **WHEN** an offer is classified as uncertain
- **THEN** a review item is created carrying the reason the classification gave
- **AND** no price point is written for it

#### Scenario: Offer without a usable identity

- **WHEN** an offer has no URL
- **THEN** it is not recorded as a match, because the match table has no stable identity for it

#### Scenario: An offer without a URL is still measured once

- **WHEN** the same URL-less offer is returned by two queries in one run
- **THEN** one price point is written, matched within the run by merchant and title

#### Scenario: The rejecting rule reaches the run's record

- **WHEN** an offer is rejected
- **THEN** the rule that rejected it is available to the run's outcome record
- **AND** still nothing is written for the offer itself

### Requirement: The same question is not asked twice

The system SHALL NOT create a review item for an offer whose uncertainty the user has already been asked about or has already decided.

A run repeated daily would otherwise create a new question for the same ambiguous offer every day, and the review queue becomes something the user abandons — the same failure alert deduplication exists to prevent, in a different table.

Restricting this to *open* items was sufficient only while nothing could be answered. Once answers exist, an answered item leaves no open item behind, so the next run finds nothing to suppress it and asks again — and the more diligently the user works through the queue, the faster it refills. A recorded decision MUST therefore suppress its own repetition as effectively as an open question does.

An offer without a URL MUST be compared with the open questions by merchant and title. It has no better identity, and without this comparison every query of every run asks about it again. No decision can be recorded against such an offer, so once its question is closed it may be asked about again.

#### Scenario: Repeated uncertain offer

- **WHEN** an offer that already has an open review item is classified as uncertain again
- **THEN** no second review item is created

#### Scenario: Repeated uncertain offer without a URL

- **WHEN** an uncertain offer without a URL is returned by three queries, and again by the next run, while its question is open
- **THEN** exactly one review item exists for it

#### Scenario: Answered question is not asked again

- **WHEN** an offer the user has already decided is encountered again
- **THEN** no new review item is created

#### Scenario: A closed question without a decision does not suppress

- **WHEN** a review item was closed without a decision being recorded against the offer
- **THEN** the offer may be asked about again, because it remains undecided

#### Scenario: Different offers ask separately

- **WHEN** two different offers of the same product are uncertain
- **THEN** each gets its own review item

### Requirement: A decided offer keeps its decision on later runs

The system SHALL let a user's decision about an offer stand on later runs, **for as long as the specification that decision was made under is in force**. The two decisions differ in what they settle.

A rejection is decisive. An offer the user rejected produces nothing, whatever the filter would conclude about it.

A confirmation settles what the filter leaves uncertain, and nothing else. The filter MUST judge a confirmed offer on every run like any other, because what stands behind an address changes: the price drops to a deposit, the last new item is sold and a used one takes its place. A confirmation that skipped the rules would record all of it, for exactly the offer the user has reason to trust.

An offer confirmed once keeps producing price points while no rule rejects it. A product's price history is only continuous if it does; suppressing the question but also dropping the offer would answer the queue's problem by opening a gap in the data, beginning on the day the user was helpful.

A count the user supplied for an offer whose unit could not be resolved MUST be reused on later runs for as long as the title states none. A count the title does state MUST win: it describes the price beside it, while the stored one answered an earlier listing.

A decision MUST NOT outlive the specification it was made under. When the specification's matching fields change, the recorded decisions are discarded and the offers are classified without them — which is not the same as being asked about again, because a specification that now discriminates decides most of them silently.

#### Scenario: Confirmed offer keeps producing price points

- **WHEN** an offer the user confirmed is seen again in a later run and no rule rejects it
- **THEN** a price point is recorded for it

#### Scenario: One per run, for a confirmed offer too

- **WHEN** several of a product's queries return the same confirmed offer in one run
- **THEN** one price point is recorded, as for any other offer

#### Scenario: A confirmed offer that is something else now

- **WHEN** a confirmed offer is seen again and is now sold as used, for a specification requiring new items
- **THEN** it is rejected like any other offer, and no price point is recorded for it

#### Scenario: Supplied unit is reused

- **WHEN** a confirmed offer whose unit the user supplied is seen again and its title still states none
- **THEN** the recorded price point uses that count

#### Scenario: The title's own count wins

- **WHEN** a confirmed offer whose unit the user supplied as one is seen again and its title now says `4x`
- **THEN** the recorded price point uses four

#### Scenario: Rejected offer produces nothing

- **WHEN** an offer the user rejected is seen again in a later run
- **THEN** no price point, match or review item is created for it

#### Scenario: A sharpened specification is applied to a previously accepted offer

- **WHEN** a constraint the offer does not satisfy is added to the specification and the offer is seen again
- **THEN** it is classified under the new specification and not carried forward as accepted

#### Scenario: A loosened specification is applied to an offer the user rejected

- **WHEN** a constraint is removed from the specification and an offer the user had rejected is seen again
- **THEN** it is classified under the new specification and not carried forward as rejected

#### Scenario: A change the filter cannot see keeps the decisions

- **WHEN** only the product's title or price threshold changed since the decision was recorded
- **THEN** the decision still stands

### Requirement: A run cannot exceed its search budget

The system SHALL count the searches a run attempts and stop before exceeding a configured ceiling.

The ceiling is a net against a loop bug, not a budget policy; how often a product is checked is what the schedule decides. It is set at 50 because the provider's free plan answers 50 searches within an hour and 250 within a month: a longer run would only collect refusals. Without a ceiling one loop bug spends a month's budget before anyone notices — and the failure is invisible until searching simply stops working.

Every attempt MUST count against the ceiling, but only an answered search MUST be reported as used. The provider charges for no failed one, and a missing key never sends any.

A product the ceiling kept out of one run MUST come first in the next. With a fixed order the products at its end would never be searched at all, while looking as active as every other.

#### Scenario: Budget exhausted mid-run

- **WHEN** a run reaches its search ceiling
- **THEN** it stops issuing searches
- **AND** the result states that the budget was exhausted and which products were not processed

#### Scenario: Budget respected across products

- **WHEN** several products would together exceed the ceiling
- **THEN** the searches actually issued do not exceed it

#### Scenario: Run within budget

- **WHEN** a run needs fewer searches than the ceiling
- **THEN** every product is processed and the result reports the number used

#### Scenario: Failed searches are not reported as used

- **WHEN** one of three searches fails and two are answered
- **THEN** the run reports two searches used and one failure

#### Scenario: Left out once, first the next time

- **WHEN** a run ends at its ceiling before reaching a product
- **THEN** the next run processes that product before those the previous one searched

### Requirement: A run reports what it did

The system SHALL return a summary of each run: how many searches were used, how many offers were classified, how many price points, matches and review items were created, how many repeated offers were skipped, and what failed.

A background run nobody watches must leave enough evidence to tell "found nothing" apart from "failed silently".

An alert that was owed and could not be delivered MUST be among the failures, with its product and the reason. It is the one failure the user cannot notice by themselves: its only symptom is silence, which is also what a price above the target sounds like.

**The counts MUST describe what was written, not what was processed.** A summary that counts an offer occurrence as a recorded match reports more matches than rows exist — and since this summary is the only evidence a scheduled run leaves, a number that overstates is worse than one that is absent.

**The summary MUST also be available per product, not only as a run total.** The pipeline already computes one per product and folds it into the total, after which which product did what no longer exists anywhere. That aggregation is what makes a product matching nothing invisible: the run's totals are healthy because eleven other products were productive. The per-product summary MUST therefore be reported alongside the total, and both MUST derive from the same value so they cannot disagree.

Which products a run **did not reach** MUST remain distinguishable from those it reached and found nothing in. The two are already different in the summary and must not be flattened by anything that consumes it. The summary MUST also say why it did not reach them: a used-up budget and a worker shutting down call for different reactions.

#### Scenario: Successful run summarised

- **WHEN** a run completes
- **THEN** the summary reports searches used, offers seen, and records created

#### Scenario: Undelivered alert reported

- **WHEN** an alert was owed and the notification server could not be reached
- **THEN** the summary's failures name the product and say that its alert was not delivered, and why

#### Scenario: Counts match what was written

- **WHEN** an offer is returned by several queries in one run
- **THEN** the recorded match is counted once, matching the single row that exists

#### Scenario: Empty result distinguished from failure

- **WHEN** a run finds no matching offers at all
- **THEN** the summary shows searches were used and zero records created, rather than looking identical to a run that never started

#### Scenario: Per-product figures survive the run

- **WHEN** a run processes several products
- **THEN** the summary reports what was done for each of them, not only the totals

#### Scenario: One quiet product among productive ones

- **WHEN** one product matches nothing while the others produce price points
- **THEN** the quiet product's own figures are reported, rather than being absorbed into a healthy total

#### Scenario: Unreached products stay distinguishable

- **WHEN** a run ends before its last products because the budget was exhausted
- **THEN** those products are reported as not reached, distinct from products that were processed and found nothing

## ADDED Requirements

### Requirement: An offer is recognised by its number where it has one

The system SHALL recognise an offer, within a run and from one run to the next, by the number the provider's address gives it, and only where there is none by the address itself.

The address is not stable. It contains the search the offer was found with, and the product it is filed under at the time. Two queries of one product deliver the same offer under two addresses, and of 38 offers found again an hour later two had been filed under another product. Recognised by its address, such an offer is measured twice, its answered question comes back, and its rejection no longer holds. The number had stayed the same for all 38.

Everything that depends on recognising an offer MUST go by the same rule: the repeat within a run, the open question, the recorded decision and its withdrawal, and the exclusion of an offer.

#### Scenario: Filed under another product

- **WHEN** an offer the user has rejected comes back under an address that names another product and the same offer number
- **THEN** it is neither measured nor asked about

#### Scenario: Two searches, one offer

- **WHEN** two queries of one product return the same offer number under addresses that differ in the search
- **THEN** one price point is written

#### Scenario: Any other address

- **WHEN** an address carries no offer number
- **THEN** the offer is recognised by the whole address

