## MODIFIED Requirements

### Requirement: A run known to have ended is settled at once

The system SHALL mark a run interrupted as soon as it is known to have ended without finishing, rather than leaving it for the next startup to discover.

Startup is the fallback for runs whose process disappeared. It is not the right answer when the process is still alive: the next startup may be a day away, and until then the record would present a dead run as one still going. That covers a run that failed outside the pipeline, and one that ended early because the worker is shutting down.

A process that ends without waiting for its run cannot know what became of it. Its record MUST stay open.

#### Scenario: A run that failed outside the pipeline is settled immediately

- **WHEN** a run ends because something outside the pipeline threw
- **THEN** its record is marked interrupted at that moment, not at the next startup

#### Scenario: Shutdown settles the run it ended

- **WHEN** the worker shuts down and the run in progress has ended after the product in hand
- **THEN** its record is marked interrupted before the process ends

#### Scenario: Shutdown does not settle an in-flight run

- **WHEN** the worker is made to end at once while a run is in progress
- **THEN** that run's record is left open, because nothing can say whether it was about to finish
