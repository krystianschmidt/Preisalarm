## ADDED Requirements

### Requirement: A rule without effect is not written

The system SHALL refuse to write a specification that states something the system cannot act on, and MUST name what is wrong in the user's language. Such a rule is stored and displayed like any other and changes nothing, or it is one no offer can meet; both look fine on every screen.

At minimum these MUST be refused:

- an entry in the brand allowlist, the required tokens or the search queries that contains neither a word nor a number
- a brand match that is demanded while no brand is named
- a required `condition` attribute that contradicts the specification's own condition
- a currency that is not a three-letter code

These checks MUST apply to writing only. A product stored before a rule existed stays readable and keeps running; made part of reading, a new rule would stop products that are working today.

#### Scenario: Entry that names nothing

- **WHEN** a specification with the required token `-` is submitted
- **THEN** it is refused and the message names the field

#### Scenario: Brand match without a brand

- **WHEN** a specification demands a brand match and its allowlist is empty
- **THEN** it is refused

#### Scenario: Condition stated twice and differently

- **WHEN** a specification with the condition `new` also requires the attribute `condition` with the value `used`
- **THEN** it is refused, because every used and every new offer would contradict it

#### Scenario: Currency sign in place of a code

- **WHEN** a specification names the currency `€`
- **THEN** it is refused and the message gives an example of a code

#### Scenario: Older product keeps running

- **WHEN** a stored specification breaks one of these rules
- **THEN** it is still read and its product is still processed

### Requirement: A refusal is readable by the user

The system SHALL report every refused specification in German and by the field names the interface uses. The messages of the validation library are part of that: they reach the same line of the same screen.

#### Scenario: Wrong value

- **WHEN** a specification with the quantity 0 is refused
- **THEN** the message names the field „Menge“ and says in German what is allowed
