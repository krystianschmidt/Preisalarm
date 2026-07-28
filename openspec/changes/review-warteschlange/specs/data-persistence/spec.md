## MODIFIED Requirements

### Requirement: Review queue storage

The system SHALL persist unresolved matching decisions as review items, so that ambiguity survives a process restart and reaches the user rather than being lost.

A review item MUST carry the product, the candidate offer, the question to put to the user, an open-or-resolved status defaulting to open, and a creation timestamp.

A review item MUST additionally carry the **structured classification reason** that caused it, and — once answered — the **decision** and the time it was made. The question text is prose written for a human and is not a reliable key: deciding whether a later uncertainty is "the same question" requires the machine-readable reason, and distinguishing a confirmation from a rejection requires more than an open-or-resolved flag. This codebase has already shipped one defect of exactly this shape, where a fixed reason string stood in for the real one and no test noticed.

#### Scenario: Review item persisted as open

- **WHEN** a review item is created for an ambiguous candidate
- **THEN** it is stored with open status and is retrievable as an outstanding question

#### Scenario: Structured reason stored alongside the question

- **WHEN** a review item is created
- **THEN** the stored item carries the classification reason in a form that can be compared, not only the German question text

#### Scenario: Resolved item leaves the queue

- **WHEN** a review item's status is set to resolved
- **THEN** it is no longer returned among outstanding questions

#### Scenario: Answer recorded with the item

- **WHEN** a review item is answered
- **THEN** the stored item carries which decision was made and when

#### Scenario: Decision survives a restart

- **WHEN** an answered review item is read after the process restarts
- **THEN** its decision and reason are readable, so a later run can suppress the same question
