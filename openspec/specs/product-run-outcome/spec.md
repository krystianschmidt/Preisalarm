# product-run-outcome

## Purpose

What a run records about each individual product it processed, and what may be
concluded from a product that produced nothing.

The failure this exists to prevent is quieter than the one `run-history`
covers, and it hides inside a healthy report. A product whose specification
matches nothing keeps being searched on schedule: the searches succeed, the
offers come back, the filter turns every one of them away. Nothing fails, so no
failure is recorded. Nothing matches, so no price point is written. The filter
was certain, so no question is raised. The run completes and reports a clean
result, and the product reads on every screen exactly like one created five
minutes ago — while it goes on spending search quota.

It is worse than the worker case in two ways. A worker with expired credentials
at least changes the state indicator; this changes nothing anywhere. And it is
per product, so most of what is tracked can be healthy while one product
quietly does nothing.

Two rules follow and drive everything below. A record exists only for a product
a run **reached**, so an absent record never means "found nothing". And what the
records establish is what happened in past runs — never a cause, and never a
claim about now.

## Requirements

### Requirement: Every product a run reaches gets an outcome record

The system SHALL record, for each product a run processed, what that run did with it: searches spent, offers seen, offers rejected by the filter, offers skipped as already decided by the user, repeated offers skipped, price points written and review items raised.

The record MUST be written for a product that produced nothing, because that is the case it exists for. A product whose offers were all rejected leaves no failure, no price point and no review item — every existing record says the run went well, and the product is indistinguishable from one whose price simply has not moved.

The figures MUST be derived from the same value the run already computes per product, so the record and the run total cannot disagree about the same run.

#### Scenario: An uneventful product is recorded

- **WHEN** a run processes a product and every offer is rejected
- **THEN** an outcome record exists for that product and that run, showing offers were seen and nothing was written

#### Scenario: A productive product is recorded the same way

- **WHEN** a run processes a product and writes price points
- **THEN** an outcome record exists with the same counts the run reports for it

#### Scenario: The record and the run total agree

- **WHEN** the outcome records of one run are added up
- **THEN** they describe the same work the run's own counts describe

### Requirement: A product the run did not reach has no record

The system SHALL record an outcome only for a product a run actually processed, and MUST NOT record zeros for one it did not.

A run can end before its last products because the search budget was exhausted, and a product added after a run cannot appear in it at all. Recording zeros for those would state that the product was searched and found nothing, which is the one conclusion the whole capability exists to make reliable.

For the same reason, the absence of a record MUST NOT be counted as an unproductive run. Absence means the product was not reached, the run predates these records, or the product did not yet exist — three different things, none of them "found nothing".

#### Scenario: Budget-exhausted product is not recorded

- **WHEN** a run ends before reaching a product because its search budget was exhausted
- **THEN** no outcome record is written for that product

#### Scenario: The product in flight when a run is interrupted

- **WHEN** a run is interrupted while processing a product
- **THEN** that product has no outcome record, because it spent work nobody counted

#### Scenario: Missing records are not read as empty results

- **WHEN** a product has records for fewer runs than exist
- **THEN** the runs without a record are excluded from what is stated about the product, not counted as runs that found nothing

### Requirement: Rejections are tallied by rule, in a form that can be grouped

The system SHALL count rejected offers by the rule that rejected them, storing the rule and the specification's side of what that rule wanted.

"Nothing matched" says a product is not working. "Nine rejected on brand, three on size" says what to change. The difference is worth storing, and it must be stored so it can be counted and compared — not as prose, which cannot be grouped and which this project has already once had to parse back out of a formatted report.

The stored detail MUST be the specification's side of the comparison — the missing token, the attribute key, the required condition — and MUST NOT be the offer's side: not the observed price, not the merchant, not the offer title. This bounds what is stored by the specification rather than by the market, and keeps a tally from becoming an unplanned archive of offers.

The tally records **the rule that decided**, which is the first one an offer contradicted and not every one it would have. That is the correct count — applying the remaining rules could not change the outcome — but it has a consequence that is easy to read past: relaxing one rule can make the counts behind it *rise*, because the same offers then fail at the next rule instead. Anything presenting these counts as a guide to editing MUST NOT imply that a number will fall when the rule above it is loosened.

Turning a stored reason into German MUST remain the responsibility of the one place that already does it, so a reason reads identically wherever it appears. That place MUST be exhaustive over the rules the filter can produce, so that adding a rule fails to build rather than silently wording it as unknown — while a rule read back from storage that this build does not know MUST still be named rather than dropped, or the tally stops adding up to the number of rejected offers shown beside it.

#### Scenario: Reasons are counted separately

- **WHEN** a run rejects offers of one product under two different rules
- **THEN** each rule's count is recorded separately for that product and run

#### Scenario: A reason can be grouped without parsing text

- **WHEN** the reasons a product's offers were rejected for are read
- **THEN** they can be grouped and counted without interpreting any prose

#### Scenario: The offer's side is not stored

- **WHEN** an offer is rejected because its price fell outside the plausible band
- **THEN** the recorded detail names the rule and the specification's threshold, not the offer's price, merchant or title

#### Scenario: One offer counts once

- **WHEN** an offer contradicts several of the specification's rules
- **THEN** it is counted against the rule that decided, not against each rule it fails

#### Scenario: A new rule cannot go unworded

- **WHEN** a rejection rule is added to the filter
- **THEN** the place that words reasons in German fails to build until it covers the new rule

#### Scenario: An unknown stored rule is still named

- **WHEN** a recorded reason names a rule this build does not know
- **THEN** it is presented as an unnamed reason rather than omitted, so the counts still add up

### Requirement: A user's own rejection is not counted as a failure to match

The system SHALL count an offer skipped because the user already rejected it separately from an offer the filter rejected.

They mean opposite things. A filter rejection may indicate a specification that matches nothing; a user rejection is the system working exactly as designed, on a decision the user made deliberately. Merging them would make a product where six offers were rejected by hand read like one that matches nothing, and the obvious response — edit the specification — would be wrong.

#### Scenario: Decided offers counted apart

- **WHEN** a run skips an offer because the user rejected it earlier
- **THEN** it is counted as a decided offer, not as a filter rejection

#### Scenario: A product with only user rejections is not shown as matching nothing

- **WHEN** every offer a product saw was one the user had already rejected
- **THEN** that is distinguishable from a product whose offers the filter rejected

### Requirement: Outcome records belong to their product

The system SHALL remove a product's outcome records when the product is deleted.

This differs deliberately from how a failure is recorded. A failure keeps a copy of the product's title so it outlives the product, because failures are read on a screen about runs, where a product is often deleted *because* it kept failing and hiding those entries would erase the evidence for the decision. An outcome record is read only in its own product's context; without the product it has no reader.

#### Scenario: Deleting a product removes its outcomes

- **WHEN** a tracked product is deleted
- **THEN** its outcome and rejection records are removed with it

### Requirement: The records support no claim about the present

The system SHALL present outcome records as facts about the runs they came from, and MUST NOT derive from them a statement about what a product is doing now or about what is wrong with it.

A product that matched nothing on every recorded run is not thereby matching nothing now — the market changes between runs, and the records begin whenever they began. Nor do the records establish *why*: an empty result is equally consistent with a specification that is too narrow and with a product nobody is selling this month. Both are for the user to judge.

Every figure drawn from these records MUST state how many runs it was drawn from and the date those records begin.

#### Scenario: No diagnosis is asserted

- **WHEN** a product's offers were all rejected across several runs
- **THEN** what is presented is what happened in those runs, not a claim that the specification is wrong

#### Scenario: No claim about now

- **WHEN** the most recent recorded run for a product produced nothing
- **THEN** that is stated as a fact about that run, not as a statement that the product is currently finding nothing

#### Scenario: Figures carry their basis

- **WHEN** a count over a product's outcome records is displayed
- **THEN** the number of runs it covers and the date the records begin are displayed with it

#### Scenario: Reading costs nothing

- **WHEN** outcome records are read
- **THEN** no search or provider request is made
