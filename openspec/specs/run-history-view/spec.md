# run-history-view

## Purpose

What the interface says about past runs.

The records existed with a single reader: an indicator showing the last run in
one line. Everything else a run stores was on disk and unreachable — which is
the failure the record itself was built to prevent, one level up. The worker
used to print a careful summary that vanished with the terminal; it then stored
one that nothing read.

The question the storage was shaped for is not „did something fail" but „which
product fails every night". `run_failures` is one row per failure precisely so
that can be counted and compared. A screen that lists runs newest-first and
stops there answers the other question and leaves that shape unused, so
recurrence is a requirement here rather than a nicety.

Against that pull sits the limit: the records begin whenever they began. Every
count therefore carries what it was drawn from, and nothing is computed that
would smooth an arbitrary window into a rate.

## Requirements
### Requirement: Recorded runs are visible

The system SHALL present the recorded runs, newest first, each stating when it ran, how it ended, and what it produced.

The records have existed with one reader: an indicator showing the last run in a single line. Everything a run stores beyond that — what it spent, what it created, which products failed — is on disk and unreachable. That is the same failure the record was built to prevent, one level up: the worker used to print a careful summary that vanished with the terminal, and now stores one nothing can read.

An entry MUST distinguish a run that completed from one that was interrupted, because they say different things about the worker: one did its work and reported, the other stopped part-way and its numbers do not exist.

#### Scenario: Runs listed newest first

- **WHEN** runs have been recorded
- **THEN** each is shown with its time, its outcome and what it produced, most recent first

#### Scenario: Nothing recorded yet

- **WHEN** no run has been recorded
- **THEN** the screen says so as a state, rather than showing an empty list

#### Scenario: An interrupted run is not shown as an empty one

- **WHEN** an interrupted run is displayed
- **THEN** its counts are shown as absent rather than as zeros, because it spent work nobody counted

#### Scenario: A completed run that found nothing says so

- **WHEN** a run completed having spent searches and found no offers
- **THEN** that reads as a completed run with nothing found, distinct from an interrupted one

### Requirement: Recurrence is answerable from the screen

The system SHALL show how often each product has failed across the recorded runs, not only which products failed in each run.

"Which product fails every night" is the question the failure records were shaped for — it is why they are one row per failure rather than a list attached to a run. A screen that only groups failures under their run answers "what went wrong last night" and leaves the reader to open twelve entries and remember. A product failing on eleven of twelve runs and one failing once would then look the same, which is the state the sidebar is already in.

**How many runs and how many failures are both required**, because they answer different questions and can point different ways. A product with three search queries that all fail produces three failures a night; one with a single query produces one. The first can therefore show fewer affected runs and more failures than the second, and either number alone would describe it wrongly.

Failures MUST be grouped so that a product's history survives its **title changing**. Titles are recorded per failure and specifications are editable, so grouping by name would split one product's record at the moment somebody renamed it — which is usually the moment they were already looking into why it fails. What is displayed MUST be the most recently recorded title, so a rename shows through rather than the screen naming a product something nobody calls it any more.

#### Scenario: A repeatedly failing product stands out

- **WHEN** one product has failed on many runs and another on one
- **THEN** the screen distinguishes them without the reader opening each run

#### Scenario: Failure counts carry their basis

- **WHEN** a count of failures is shown for a product
- **THEN** how many runs it was drawn from, and the date the records begin, are shown with it

#### Scenario: Failures and affected runs are both stated

- **WHEN** a product fails on several of its search queries in one run
- **THEN** the number of failures and the number of runs affected are both shown, because one is not derivable from the other

#### Scenario: A renamed product keeps one history

- **WHEN** a product was renamed between two runs it failed on
- **THEN** its failures are counted as one product's, under the name it now has

#### Scenario: A failure keeps its query

- **WHEN** a failure was tied to a particular search query
- **THEN** that query is available, because two failures of one product can have different causes

### Requirement: A failure outlives the product it names

The system SHALL show a recorded failure with the product name it stored, whether or not that product still exists, and MUST NOT offer a link to a product that is gone.

The name is stored on the failure for exactly this reason. A product is often deleted *because* it kept failing, so hiding those entries would erase the evidence for the decision — and a link to a deleted product is a dead end presented as an offer.

#### Scenario: Deleted product still named

- **WHEN** a failure refers to a product that has since been deleted
- **THEN** the entry still names it

#### Scenario: No link to what is gone

- **WHEN** the product a failure names no longer exists
- **THEN** no link to it is offered

#### Scenario: Link where the product remains

- **WHEN** the product a failure names still exists
- **THEN** the entry links to it

### Requirement: Nothing is claimed beyond the records

The system SHALL present only what the recorded runs establish.

The records begin whenever they began. A success rate, a trend, or a "usually" over that window states something about a period the records do not cover — and unlike a raw count, a rate hides how little it was computed from. The screen MUST NOT present one.

Nor may it claim anything about the present: that a failure is still occurring, that a product is currently broken, or when the next run will be. A run record is a past fact, and the worker is a separate process whose liveness nothing here observes.

#### Scenario: No rate or trend

- **WHEN** the run history is displayed
- **THEN** no success rate, average or trend over the recorded period is presented

#### Scenario: No claim about now

- **WHEN** a product has failed on every recorded run
- **THEN** the screen states that as a fact about those runs, not as a claim that it is failing now

#### Scenario: No next-run time

- **WHEN** the run history is displayed
- **THEN** no next scheduled run is presented

### Requirement: The history is a record, not a control surface

The system SHALL NOT offer re-running, retrying, or deleting a recorded run.

A run is a past fact and cannot be re-run — a second run is a different run. Deleting one removes the evidence that it happened, which is the opposite of what the record is for. Where a run reveals a product that keeps failing, the response is to change that product, and the surfaces for that already exist.

#### Scenario: No action on a past run

- **WHEN** a run entry is displayed
- **THEN** no control is offered that would re-run, retry or delete it

#### Scenario: Reading costs nothing

- **WHEN** the run history is opened
- **THEN** no search or provider request is made
