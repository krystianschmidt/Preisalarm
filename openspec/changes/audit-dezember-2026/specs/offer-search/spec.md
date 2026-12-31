## MODIFIED Requirements

### Requirement: Verified RawOffer contract

The system SHALL expose search results as a `RawOffer` structure whose field mapping is confirmed against observed live responses. Those responses SHALL be kept unmodified in the repository, and the findings document SHALL say what they show. A field that is documented but was in none of them SHALL be named there as unconfirmed.

Each `RawOffer` MUST carry the offer's title, price, currency, merchant, URL and thumbnail, and two statements the provider makes about the listing: that the item is used or refurbished, and that the price is one month's payment. Fields MUST be classified as guaranteed or optional, and every optional field MUST be typed to permit absence.

The mapping MUST NOT silently substitute a default for a missing value. An absent price MUST surface as `null`, never as `0`. A currency the listing does not make clear MUST surface as `null`, never as the euro.

Where a merchant sells in another currency, the provider states the converted price and beside it the one the merchant asks. The offer MUST carry the merchant's amount and currency. The conversion is Google's, of that day, and nobody can pay it. A merchant's currency that cannot be named MUST NOT surface as `null`: it is known to be another one.

An offer's address MUST be a web address or `null`. It is rendered as a link and sent in notifications, so a value of any other scheme is not an address. The provider delivers addresses with spaces in them. They MUST be passed on in the form a browser would open, and otherwise unchanged.

#### Scenario: Live response mapped to offers

- **WHEN** a response containing shopping results is mapped
- **THEN** each result yields one `RawOffer` whose fields are populated from the response fields named in the findings document

#### Scenario: Result without a parseable price

- **WHEN** a result in the response has no numeric extracted price
- **THEN** the resulting `RawOffer` carries a `null` price
- **AND** the offer is still returned rather than discarded

#### Scenario: Result without a merchant or thumbnail

- **WHEN** a result omits the merchant or thumbnail field
- **THEN** the corresponding `RawOffer` fields are `null` and no placeholder value is invented

#### Scenario: Price in another currency

- **WHEN** a result's displayed price reads „$498.00“
- **THEN** the offer carries the currency `USD`

#### Scenario: Converted price

- **WHEN** a result shows „363,16 €“ and states „1.086.000 TZS“ as the merchant's own price
- **THEN** the offer carries the price 1 086 000 and the currency `TZS`

#### Scenario: Monthly rate in place of a price

- **WHEN** a result's numeric price equals the instalment stated beside it
- **THEN** the offer is marked as a monthly rate

#### Scenario: Address with spaces

- **WHEN** a result's link contains the search as it was typed, with its spaces
- **THEN** the offer's address has them encoded and is otherwise the same

#### Scenario: Address that is no web address

- **WHEN** a result's link starts with `javascript:`
- **THEN** the offer carries no address

### Requirement: Response shape validation

The system SHALL validate the provider's response against a schema before mapping it, so that an upstream field rename fails loudly at the boundary instead of silently producing empty offers.

When the response cannot be validated, the system MUST raise an error identifying which part of the response failed. A search that went well and found nothing MUST be treated as a valid response yielding zero offers, not as an error. The provider states this in the same field it uses for failures, so the field alone MUST NOT decide: a stated total of zero, or a search reported as successful, does.

#### Scenario: Response missing the results container

- **WHEN** the provider returns a body with no shopping-results container and no statement that nothing was found
- **THEN** the system raises a validation error naming the missing container
- **AND** does not return an empty offer list that would be mistaken for "no offers found"

#### Scenario: Well-formed response with no matches

- **WHEN** the provider returns a valid response whose results container is an empty list
- **THEN** the system returns zero offers without raising an error

#### Scenario: Empty answer as the provider documents it

- **WHEN** the search is reported as successful and the error field reads "Google hasn't returned any results for this query."
- **THEN** the system returns zero offers without raising an error

#### Scenario: Failed search

- **WHEN** the error field carries a text and the search is not reported as successful
- **THEN** the system raises an error quoting that text

### Requirement: Transport and quota failure reporting

The system SHALL distinguish transport failures, provider errors, and quota exhaustion from each other, because the caller's correct response differs in each case.

A quota-exhaustion response MUST be surfaced as a distinct, identifiable error condition rather than a generic failure, so later scheduling work can react to it without parsing error text. The provider answers an exhausted month and a throttled hour with the same status. The status alone MUST NOT be read as an exhausted quota: one is over within the hour, the other lasts until the month ends.

A request MUST be given up on after a stated time, so that one answer that never comes cannot hold the whole run. A connection that breaks off while the answer is being read MUST be reported as a transport failure.

Every message MUST be free of the API key, and so MUST be anything attached to the error. The request address contains the key, and a logger prints attached causes too. Messages are stored in the run record and shown there, so they MUST be in German.

#### Scenario: Provider returns a non-success status

- **WHEN** the provider responds with a non-success HTTP status
- **THEN** the system raises an error carrying that status
- **AND** the error message excludes the API key

#### Scenario: Provider reports quota exhausted

- **WHEN** the provider indicates the search quota has been exhausted
- **THEN** the system raises an error that callers can identify as quota exhaustion specifically

#### Scenario: Hourly limit reached

- **WHEN** the provider answers with status 429 and its text names the hourly limit
- **THEN** the system raises a response error with that status, not quota exhaustion

#### Scenario: Provider never answers

- **WHEN** the provider accepts the request and does not respond
- **THEN** the request ends after the time limit with a transport error
- **AND** the run continues with the next query

#### Scenario: Key kept out of the whole error

- **WHEN** a request fails and the error is written out with everything attached to it
- **THEN** the output does not contain the API key
