## ADDED Requirements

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
