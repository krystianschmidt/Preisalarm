# search-pipeline

## Purpose

Processing a tracked product end to end. Covers the order of operations, where each verdict is routed, the single-resolution rule, failure isolation at query and product level, review-item creation and deduplication, the search budget, and what a run reports about itself.

This is where the components meet. Each was verified against inputs its own tests constructed, so whether the shape the filter accepts is the shape the tables want is a question only this capability answers.

Two constraints are inherited rather than chosen: searches are metered against a small monthly allowance, so the budget is a property of the run rather than of a product; and external services fail unpredictably, so a failure is contained to the smallest scope that failed. A run that stopped at the first problem would silently skip everything after it while appearing to have completed.

## Requirements

### Requirement: A product is processed query by query, offer by offer

The system SHALL process a tracked product by running each of its search queries and classifying every returned offer against the product's specification.

Only active products are processed. A paused product MUST NOT consume a search, because searches are a metered resource and a paused product is one the user asked the system to stop working on.

#### Scenario: Active product with several queries

- **WHEN** a product with three search queries is processed
- **THEN** each query is run and every offer it returns is classified

#### Scenario: Paused product

- **WHEN** the set of products to process is selected
- **THEN** paused products are excluded and consume no search

#### Scenario: Query returning no offers

- **WHEN** a query returns an empty result
- **THEN** processing continues with the next query without error

### Requirement: Each verdict has exactly one destination

The system SHALL route every classified offer to a single outcome: an accepted offer becomes a price point and a match, a rejected offer is discarded, and an uncertain offer becomes a review item.

An uncertain offer MUST NOT be silently discarded. It is the case the system exists to surface, and dropping it would make the review queue permanently empty while the tool quietly ignored ambiguous results.

**One outcome per offer, not per occurrence.** A product's specification carries several search queries, and a well-ranked offer comes back from more than one of them. The same offer seen twice in one run is one measurement, so it MUST produce one price point — the second occurrence is a repeat of the search result, not a repeat of the observation.

A skipped repeat MUST be reported. A rule that quietly drops writes is indistinguishable from a rule that never fires, and this defect survived ten changes precisely because nothing said it was happening.

Discarding a rejected offer is correct, but **the rule that rejected it MUST NOT be discarded with it**. That rule is the only evidence distinguishing a product whose offers are all being turned away from one nobody is selling. The classification already carries a structured reason; it MUST reach whatever records the run's outcome rather than ending in the branch that dropped the offer. Reaching that record MUST NOT cause anything to be written for the offer itself — the destination stays "nowhere", and only the tally changes.

#### Scenario: Accepted offer recorded

- **WHEN** an offer is classified as accepted
- **THEN** a price point is written and the match is recorded for that product and URL

#### Scenario: The same offer from two queries is measured once

- **WHEN** two of a product's queries return the same offer in one run
- **THEN** exactly one price point exists for it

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

### Requirement: The price unit is resolved once per offer

The system SHALL resolve an offer's price unit exactly once and use that same resolution both for classification and for what is stored.

Resolving twice invites the judged value and the stored value disagreeing after a rule change, which would produce a price point whose recorded bundle count contradicts the decision that admitted it.

#### Scenario: Stored bundle count matches the judged one

- **WHEN** an accepted offer is recorded
- **THEN** the stored bundle count is the one the classification used

#### Scenario: Unresolved reason stored with the review item

- **WHEN** an offer's unit could not be resolved
- **THEN** the recorded reason is the actual cause from that resolution, not a fixed value

### Requirement: A failure is contained to the smallest scope that failed

The system SHALL isolate failures so that one failing query does not abort the product, and one failing product does not abort the run.

External services fail unpredictably and stored data can be invalid. A run that stops at the first problem would silently skip every product after it while appearing to have completed.

#### Scenario: One query fails

- **WHEN** one of a product's queries raises an error
- **THEN** the remaining queries for that product are still run
- **AND** the failure is reported rather than swallowed

#### Scenario: One product fails

- **WHEN** processing one product raises an error
- **THEN** the remaining products are still processed

#### Scenario: A stored specification no longer validates

- **WHEN** a product's stored specification fails validation
- **THEN** that product is reported as failed and the run continues

#### Scenario: Failures are visible in the result

- **WHEN** a run completes with failures
- **THEN** the result states which products and which queries failed, and why

### Requirement: The same question is not asked twice

The system SHALL NOT create a review item for an offer whose uncertainty the user has already been asked about or has already decided.

A run repeated daily would otherwise create a new question for the same ambiguous offer every day, and the review queue becomes something the user abandons — the same failure alert deduplication exists to prevent, in a different table.

Restricting this to *open* items was sufficient only while nothing could be answered. Once answers exist, an answered item leaves no open item behind, so the next run finds nothing to suppress it and asks again — and the more diligently the user works through the queue, the faster it refills. A recorded decision MUST therefore suppress its own repetition as effectively as an open question does.

The decision MUST be consulted **before** the offer is classified. Re-deciding an answered offer and then discarding the verdict would still let a changed rule turn a confirmed offer into a rejected one behind the user's back.

#### Scenario: Repeated uncertain offer

- **WHEN** an offer that already has an open review item is classified as uncertain again
- **THEN** no second review item is created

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

The system SHALL treat an offer the user confirmed as accepted on subsequent runs, and one the user rejected as producing nothing, **for as long as the specification that decision was made under is in force**.

An offer confirmed once is a decision about that offer, and a product's price history is only continuous if the offer keeps producing price points. Suppressing the question but also dropping the offer would answer the queue's problem by opening a gap in the data — the confirmation would silence the system rather than teach it, and the gap would begin on the day the user was helpful.

A count the user supplied for an offer whose unit could not be resolved MUST be reused on later runs. That unit will be unresolvable again, so without it the offer could never be recorded a second time.

The recorded decision is consulted **before** the filter runs, which is what makes it decisive. That is also why it MUST NOT outlive the specification it was made under: a decision made while the specification could decide nothing would otherwise stand permanently, and every constraint added afterwards would be stored, displayed, and never applied to that offer. When the specification's matching fields change, the recorded decisions are discarded and the offers are classified again — which is not the same as being asked about again, because a specification that now discriminates decides most of them silently.

#### Scenario: Confirmed offer keeps producing price points

- **WHEN** an offer the user confirmed is seen again in a later run
- **THEN** a price point is recorded for it

#### Scenario: One per run, for a confirmed offer too

- **WHEN** several of a product's queries return the same confirmed offer in one run
- **THEN** one price point is recorded, as for any other offer

#### Scenario: Supplied unit is reused

- **WHEN** a confirmed offer whose unit the user supplied is seen again
- **THEN** the recorded price point uses that count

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
- **THEN** the decision still stands and the offer is not classified again

### Requirement: A run cannot exceed its search budget

The system SHALL count the searches a run performs and stop before exceeding a configured ceiling.

The free tier is roughly 100 searches per month and a single fuzzy specification generates several queries per run. Without a ceiling, one loop bug spends a month's budget before anyone notices — and the failure is invisible until searching simply stops working.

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

### Requirement: Alerting runs once per product

The system SHALL evaluate alerting once per product, after that product's price points have been written, rather than once per offer.

Evaluating per offer would send several notifications for one run when several merchants sit below the target, and the alerting layer's deduplication is defined per product.

#### Scenario: Several accepted offers, one evaluation

- **WHEN** a product's run records four accepted offers, several below target
- **THEN** alerting is evaluated once for that product

#### Scenario: Evaluation follows the writes

- **WHEN** alerting is evaluated
- **THEN** it sees the price points this run recorded

#### Scenario: Product with no accepted offers

- **WHEN** a run records no price points for a product
- **THEN** alerting still runs and simply finds nothing owed

### Requirement: A run reports what it did

The system SHALL return a summary of each run: how many searches were used, how many offers were classified, how many price points, matches and review items were created, how many repeated offers were skipped, and what failed.

A background run nobody watches must leave enough evidence to tell "found nothing" apart from "failed silently".

**The counts MUST describe what was written, not what was processed.** A summary that counts an offer occurrence as a recorded match reports more matches than rows exist — and since this summary is the only evidence a scheduled run leaves, a number that overstates is worse than one that is absent.

**The summary MUST also be available per product, not only as a run total.** The pipeline already computes one per product and folds it into the total, after which which product did what no longer exists anywhere. That aggregation is what makes a product matching nothing invisible: the run's totals are healthy because eleven other products were productive. The per-product summary MUST therefore be reported alongside the total, and both MUST derive from the same value so they cannot disagree.

Which products a run **did not reach** MUST remain distinguishable from those it reached and found nothing in. The two are already different in the summary and must not be flattened by anything that consumes it.

#### Scenario: Successful run summarised

- **WHEN** a run completes
- **THEN** the summary reports searches used, offers seen, and records created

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
