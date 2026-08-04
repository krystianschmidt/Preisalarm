# run-history

## Purpose

What the worker records about its own runs, and what may be claimed from those
records.

The pipeline collects failures instead of throwing, because a scheduled run has
nobody watching. That trade is only sound if something durable reads the
outcome — and printing it reaches a terminal that gets closed, or a service
log nobody opens.

The failure this capability exists to prevent is specific and quiet: a worker
whose credentials expired keeps starting on schedule, fails every query, writes
nothing, and is indistinguishable from a week in which no price moved. Every
screen then shows stale data with no sign that it is stale.

Two rules follow from that and drive everything below. The record is written
when a run **starts**, so a run that died leaves evidence. And nothing is
claimed that the records do not establish — in particular no next-run time,
which would assert that a worker is alive.

## Requirements
### Requirement: A run records itself before it does any work

The system SHALL record a run when it begins, not when it ends, and complete that record with the outcome afterwards.

A record written only on success is missing in exactly the case worth seeing. A run killed part-way, an unhandled crash, a machine that slept — each would leave nothing, and "no record" is indistinguishable from "the worker never started". That is the failure this whole capability exists to make visible: a worker that no longer works looks identical to a market where no price moved.

It is also what makes the pipeline's design sound. Failures are collected instead of thrown on the grounds that a scheduled run has nobody watching; that trade assumes something durable reads the outcome.

#### Scenario: Record exists while the run is in progress

- **WHEN** a run has started and not yet finished
- **THEN** a record for it already exists, with its start time

#### Scenario: Outcome completes the existing record

- **WHEN** a run finishes
- **THEN** its existing record is completed rather than a second one created

#### Scenario: A killed run leaves evidence

- **WHEN** a run is terminated before it can finish
- **THEN** its record remains, showing that a run started and did not complete

### Requirement: An outcome is written once

The system SHALL complete only a record that is still open, and MUST NOT overwrite an outcome that has already been settled.

A record settled as interrupted was settled because another process concluded the run was dead. A straggler from that run completing it afterwards would contradict a record that may already have been read, and would replace "this worker is being cut short" with "everything is fine" — the reassuring direction, which is the one to refuse.

The same rule makes closing twice harmless: the second attempt finds nothing open and changes nothing, rather than appending a second record for one run.

#### Scenario: A settled record is not rewritten

- **WHEN** a run whose record was already closed as interrupted attempts to complete
- **THEN** the record keeps its interrupted outcome and gains no counts

#### Scenario: Completing twice changes nothing

- **WHEN** the same run is completed a second time
- **THEN** there is still one record for it

#### Scenario: No failures attach to a settled record

- **WHEN** a completion is refused because the record was already settled
- **THEN** none of its failures are recorded either, because they belong to an outcome that was not accepted

### Requirement: A run known to have ended is settled at once

The system SHALL mark a run interrupted as soon as it is known to have ended without finishing, rather than leaving it for the next startup to discover.

Startup is the fallback for runs whose process disappeared. It is not the right answer when the process is still alive and simply failed outside the pipeline: the next startup may be a day away, and until then the record would present a dead run as one still going.

#### Scenario: A run that failed outside the pipeline is settled immediately

- **WHEN** a run ends because something outside the pipeline threw
- **THEN** its record is marked interrupted at that moment, not at the next startup

#### Scenario: Shutdown does not settle an in-flight run

- **WHEN** the worker shuts down while a run is in progress
- **THEN** that run's record is left open, because completing it would record work that was not done and marking it interrupted would race a run that may still be finishing normally

### Requirement: A run that never finished is reported as interrupted

The system SHALL close any record left unfinished by a previous process, marking it interrupted, before scheduling or starting new work.

An unfinished record must not stay unfinished forever: a permanently "in progress" run becomes the new fabricated state, and a screen reading it would report activity that stopped days ago. Startup is the moment when nothing else is in flight, so it is where the question can be answered without guessing.

The system MUST NOT infer that a run failed from how long it has been open. That needs a staleness threshold, and any threshold is wrong for every schedule but the one it was chosen for.

#### Scenario: Stale record closed at startup

- **WHEN** the worker starts and finds a record left in progress by an earlier process
- **THEN** that record is closed as interrupted before any run is scheduled

#### Scenario: Interrupted is not the same as failed

- **WHEN** an interrupted record is read
- **THEN** it is distinguishable from a run that completed with failures, because the two say different things about the worker

#### Scenario: No inference from age

- **WHEN** a record has been in progress for a long time
- **THEN** nothing concludes from the duration alone that the run failed

### Requirement: Startup recovery requires exclusive worker ownership

The system SHALL recover unfinished run records only after it has established that no other live worker owns the database.

An open run belonging to a live owner MUST remain open. A contending process that is refused ownership MUST NOT mark that run interrupted or otherwise change any run or failure record. After ownership left by a dead process has been atomically reclaimed, the new owner SHALL settle unfinished records before starting or scheduling new work.

This ordering, rather than the age of a run, establishes that the process which could still complete it is gone.

#### Scenario: Live owner's run remains open

- **WHEN** a second worker starts while the current owner has an unfinished run
- **THEN** the second worker is refused and the unfinished run remains unchanged

#### Scenario: Refused startup performs no recovery

- **WHEN** worker ownership cannot be established
- **THEN** no run or run-failure record is inserted, updated, or deleted

#### Scenario: Dead owner's run is recovered

- **WHEN** a new worker reclaims ownership from a process proven not to exist
- **THEN** unfinished run records are marked interrupted before any new work starts

#### Scenario: Recovery still ignores age

- **WHEN** an unfinished run is old but its owner is still alive or owner liveness is ambiguous
- **THEN** elapsed time alone does not cause that run to be settled

### Requirement: A run records what it did, in the shape it was reported

The system SHALL store the run's outcome: how many searches it spent, how many offers it saw, what it created, whether the search budget was exhausted, and when it finished.

These are the numbers the run summary already produces. Storing them makes the summary survive the process rather than the terminal, which is the difference between a report and a record.

The stored outcome and the printed report MUST be derived from the same value, so the two cannot disagree about the same run.

#### Scenario: Counts stored

- **WHEN** a run completes
- **THEN** its record carries the searches spent, offers seen and records created

#### Scenario: A truncated run says so

- **WHEN** a run stops because the search budget was exhausted
- **THEN** its record states that, so a short run is not read as a quiet one

#### Scenario: An empty run is distinguishable from no run

- **WHEN** a run spends searches and finds nothing
- **THEN** its record shows a completed run with nothing found, not the absence of a run

### Requirement: Each failure is recorded on its own

The system SHALL record every failure of a run individually, with the product it belongs to and the query where one applies.

The valuable question is not "did something fail" but "which product fails every night". That cannot be answered by prose in a column: it needs one row per failure, so failures can be counted, grouped and compared across runs. Storing the formatted report instead and parsing it back is a defect shape this project has shipped once already.

The product's title MUST be recorded with the failure, not only a reference to the product. A failure often concerns a product that was afterwards deleted, and a record that cannot name what failed is barely a record.

**Recording it is not enough.** A question that can be answered and never is has the same practical value as one that cannot — the records were normalised for a purpose, and until something establishes recurrence, the shape is paid for and unused. Some surface MUST therefore make recurrence available; storing failures in a countable form while every reader shows only the newest run leaves the reader unable to tell a product that failed once from one that fails nightly.

#### Scenario: Failures recorded separately

- **WHEN** a run completes with several failures
- **THEN** each is recorded on its own, with its product and, where applicable, its query

#### Scenario: Recurrence is answerable

- **WHEN** the same product has failed on several runs
- **THEN** that can be established from the records without parsing any report text

#### Scenario: Recurrence is actually established somewhere

- **WHEN** failures have accumulated across runs
- **THEN** some surface reports how often each product has failed, rather than only what failed most recently

#### Scenario: A failure outlives its product

- **WHEN** the product a recorded failure refers to is deleted
- **THEN** the failure still names which product it concerned

### Requirement: A run records the products it reached, not only the ones that failed

The system SHALL record what a run did with each product it processed, alongside the failures it records.

The failure records answer "which product fails every night". They cannot answer "which product is being searched and never matching anything", because that product does not fail: its searches succeed, its offers come back, and the filter turns every one of them away. It writes nothing and throws nothing, so it appears in no record at all while the run reports a clean result.

This is the same failure this capability was created to prevent, one level down. The worker case — a process that keeps starting, fails everything and looks identical to a quiet week — is loud once someone looks, because the state indicator changes. The product case changes nothing anywhere, and it is per product, so most of the tracked products can be healthy while one spends quota indefinitely for no result.

A failure and an empty result MUST remain separate records. They mean different things, and every existing reader of the failure records treats a row as evidence that something went wrong.

#### Scenario: A product that produced nothing is recorded

- **WHEN** a run processes a product, sees offers and matches none of them
- **THEN** a record exists showing what that run did with that product

#### Scenario: An empty result is not recorded as a failure

- **WHEN** a product produces nothing without anything failing
- **THEN** no failure record is created for it

#### Scenario: Failures keep their meaning

- **WHEN** the failure records are counted
- **THEN** products that merely found nothing do not appear among them

### Requirement: Nothing is claimed about a run that is not recorded

The system SHALL present only what the records establish, and MUST NOT derive a worker's state from configuration.

A schedule says when a *running* worker would next act. Nothing in the stored records establishes that a worker is running, so a next-run time computed from the schedule is a claim about a process that may have stopped days ago — reassuring, plausible, and unfounded. The prototype displays exactly that.

Where no run has ever been recorded, the system MUST say so rather than presenting an unknown state as an inactive one or as a working one.

This extends to **figures aggregated from the records**. A sum over runs inherits every gap in the runs: work done before recording began, and work done outside a run entirely, are absent from it. Such a figure MUST therefore be presented as a lower bound together with the period it covers, and MUST NOT be subtracted from an allowance to imply a remainder. A total that silently under-reports is worse than no total, because it reads as headroom.

A run that recorded no counts MUST contribute nothing to such a total rather than contributing zero. An interrupted run spent work nobody counted; treating it as a zero would fold an unknown into the sum as though it were known, which is the same under-reporting one level down. The count of runs the total actually covers MUST therefore be reported with it, so a total drawn from few runs is not read as a total drawn from all of them.

#### Scenario: No next-run time asserted

- **WHEN** the worker's state is displayed
- **THEN** no next scheduled time is presented, because no record establishes that a worker is running

#### Scenario: No runs yet

- **WHEN** no run has ever been recorded
- **THEN** that is stated as such, rather than as a claim that automatic search is off or on

#### Scenario: A failed run is not shown as a successful one

- **WHEN** the most recent run completed with failures
- **THEN** the displayed state says so rather than reporting only that a run happened

#### Scenario: Secrets stay out of the record

- **WHEN** a failure message would contain a key, token or topic value
- **THEN** it is not stored, because a record is read on screen and kept indefinitely

#### Scenario: An aggregate carries the period it covers

- **WHEN** a total derived from the run records is displayed
- **THEN** the date from which runs have been recorded is displayed with it

#### Scenario: An aggregate is not turned into a remainder

- **WHEN** a total derived from the run records is displayed
- **THEN** it is not subtracted from an allowance to present what is left

#### Scenario: A run without counts is not counted as zero

- **WHEN** a total is derived and one of the runs recorded no counts
- **THEN** that run contributes nothing to the total and is not included in the count of runs it covers

#### Scenario: How many runs the total covers is stated

- **WHEN** a total derived from the run records is displayed
- **THEN** the number of runs it was drawn from is displayed with it
