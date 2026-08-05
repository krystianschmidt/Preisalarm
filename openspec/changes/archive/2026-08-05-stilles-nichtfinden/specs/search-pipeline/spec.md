## MODIFIED Requirements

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
