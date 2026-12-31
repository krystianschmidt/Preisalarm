## ADDED Requirements

### Requirement: A search can be started from the product

The system SHALL offer to search a product now, and MUST state beforehand how many searches that takes and how many are left where that is known.

While the search is waiting or running, the page says which. Afterwards it says when it was and what came of it: prices and questions, nothing found, or why it failed. An answer about all products MUST NOT be shown as one about this product.

#### Scenario: Search from the product page

- **WHEN** the user starts a search
- **THEN** the page shows that it is waiting, then running, then the result, without being reloaded

#### Scenario: Searched a moment ago

- **WHEN** the last search is less than an hour old
- **THEN** the page says that the provider will repeat its answer and that nothing new is to be expected

#### Scenario: No worker is reporting

- **WHEN** no worker has reported for three minutes
- **THEN** the page says that the search will only start once it is running again

#### Scenario: Paused product

- **WHEN** a product is paused
- **THEN** no search is offered
