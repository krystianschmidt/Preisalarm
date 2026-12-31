# offer-search

## Purpose

Retrieving raw product offers from the SERP provider. Covers query execution, region configuration, the `RawOffer` contract and which of its fields are guaranteed vs. optional, error and quota-failure behavior, and the recorded fixture used for deterministic testing.

This is the only sanctioned route to market data. Direct scraping of price-comparison sites is out of bounds, and the provider's free plan (250 searches a month, 50 an hour) makes every live request a metered resource.

## Requirements

### Requirement: Google Shopping query execution

The system SHALL retrieve product offers by querying the SerpApi Google Shopping engine over HTTP, using region settings drawn from the environment so results reflect the German market by default.

The request MUST include the `engine`, `q`, and `api_key` parameters. The `gl`, `hl`, and `google_domain` parameters MUST be read from `SEARCH_GL`, `SEARCH_HL`, and `SEARCH_GOOGLE_DOMAIN` respectively, defaulting to `de`, `de`, and `google.de` when unset.

The API key MUST be read from the `SERPAPI_KEY` environment variable and MUST NOT appear in log output, error messages, or committed files.

#### Scenario: Query issued with default region settings

- **WHEN** a search is executed for the query `Winterreifen 205/55 R16 Continental` and no `SEARCH_*` variables are set
- **THEN** the outgoing request targets the Google Shopping engine with `gl=de`, `hl=de`, and `google_domain=google.de`
- **AND** the request carries the query string unmodified

#### Scenario: Region settings overridden by environment

- **WHEN** `SEARCH_GL` is set to `at` and `SEARCH_GOOGLE_DOMAIN` is set to `google.at`
- **THEN** the outgoing request uses those values in place of the defaults

#### Scenario: API key absent

- **WHEN** a search is executed and `SERPAPI_KEY` is unset or empty
- **THEN** the system raises a configuration error before any network request is made
- **AND** the error names the missing variable without disclosing any partial value

### Requirement: Verified RawOffer contract

The system SHALL expose search results as a `RawOffer` structure whose field mapping is derived from an observed live response, not from assumption.

Each `RawOffer` MUST carry the offer's title, price, currency, merchant, URL, and thumbnail. Fields MUST be classified as guaranteed (always present in observed responses) or optional (absent or null in at least one observed result), and every optional field MUST be typed to permit absence. The classification MUST be recorded in the change's findings document alongside the response fixture that justifies it.

The mapping MUST NOT silently substitute a default for a missing value. An absent price MUST surface as `null`, never as `0`.

#### Scenario: Live response mapped to offers

- **WHEN** a recorded live response containing shopping results is mapped
- **THEN** each result yields one `RawOffer` whose fields are populated from the response fields identified in the findings document

#### Scenario: Result without a parseable price

- **WHEN** a result in the response has no numeric extracted price
- **THEN** the resulting `RawOffer` carries a `null` price
- **AND** the offer is still returned rather than discarded

#### Scenario: Result without a merchant or thumbnail

- **WHEN** a result omits the merchant or thumbnail field
- **THEN** the corresponding `RawOffer` fields are `null` and no placeholder value is invented

### Requirement: Response shape validation

The system SHALL validate the provider's response against a schema before mapping it, so that an upstream field rename fails loudly at the boundary instead of silently producing empty offers.

When the response cannot be validated, the system MUST raise an error identifying which part of the response failed. An empty result set that is otherwise well-formed MUST be treated as a valid response yielding zero offers, not as an error.

#### Scenario: Response missing the results container

- **WHEN** the provider returns a body with no shopping-results container and no explicit empty marker
- **THEN** the system raises a validation error naming the missing container
- **AND** does not return an empty offer list that would be mistaken for "no offers found"

#### Scenario: Well-formed response with no matches

- **WHEN** the provider returns a valid response whose results container is an empty list
- **THEN** the system returns zero offers without raising an error

### Requirement: Transport and quota failure reporting

The system SHALL distinguish transport failures, provider errors, and quota exhaustion from each other, because the caller's correct response differs in each case.

A quota-exhaustion response MUST be surfaced as a distinct, identifiable error condition rather than a generic failure, so later scheduling work can react to it without parsing error text.

#### Scenario: Provider returns a non-success status

- **WHEN** the provider responds with a non-success HTTP status
- **THEN** the system raises an error carrying that status
- **AND** the error message excludes the API key

#### Scenario: Provider reports quota exhausted

- **WHEN** the provider indicates the search quota has been exhausted
- **THEN** the system raises an error that callers can identify as quota exhaustion specifically

### Requirement: Recorded response fixture

The system SHALL retain at least one real, unmodified provider response as a committed fixture, so that matching and pipeline development can proceed without spending the monthly search quota.

The fixture MUST be captured from a live query representative of the project's showcase case (a fuzzy tyre category). Any credential appearing in the captured payload MUST be removed before the fixture is committed. The fixture MUST retain the provider's original field names and value shapes; it MUST NOT be hand-edited to match expectations.

#### Scenario: Fixture captured from a live query

- **WHEN** the capture script is run with a valid API key and a query
- **THEN** the complete response body is written to a fixture file under the fixtures directory
- **AND** any occurrence of the API key is stripped from the written file

#### Scenario: Fixture drives tests without network access

- **WHEN** the offer-mapping tests are run with no network access available
- **THEN** the tests pass by reading the committed fixture
- **AND** no outbound request is attempted

### Requirement: Quota discipline in automated runs

The system SHALL NOT issue live provider requests as a side effect of running the test suite or of ordinary development commands. Live requests MUST occur only when a capture or spike script is invoked deliberately.

#### Scenario: Test suite executed

- **WHEN** the full test suite is run
- **THEN** zero live provider requests are made regardless of whether `SERPAPI_KEY` is present in the environment
