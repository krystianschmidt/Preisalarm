## MODIFIED Requirements

### Requirement: Bundle count detection from offer titles

The system SHALL determine how many items an offer's price covers by examining the offer title for explicit bundle markers, using deterministic pattern matching with no model involvement.

Detection MUST recognise the German and international bundle phrasings, at minimum: a leading or trailing multiplier (`4x`, `4 x`, `x4`), an explicit piece count (`4 Stück`, `4 Stk`, `4er Pack`, `2-er Satz`, `Doppelpack`), a number of tyres or wheels that opens the title (`4 Winterreifen …`), and set vocabulary (`Satz`, `Set`, `Komplettsatz`). Matching MUST be case-insensitive, with one exception: a capital `X` before a number is a model name (`BMW X5`). A `5er Radsatz` behind the maker's name `BMW` is a set of wheels for that car and not five of them.

A number in a title divides the price, so it MUST be a quantity before it is used as one. A count MUST be taken as stated only where the number can mean nothing else: a piece count, a multiplier that opens the title, or one that stands before a tyre size. Anywhere else a multiplier describes the goods as often as it counts them (`10x Zoom`, `2x HDMI`); it MUST count only when it says what the specification asks for, and MUST otherwise be treated as absent. Dividing by a zoom factor reports a tenth of the price, and that is a false alert.

A number that states what must be ordered or what is left (`ab 4 Stück`, `4 Stück verfügbar`), a dimension (`5x112`, `7x16`) and a clothing size (`3XL`) are no bundle markers.

When several markers appear in one title, detection MUST NOT pick arbitrarily. Markers that agree on a count resolve to that count; markers that disagree MUST produce the unknown verdict. A stated count is not in disagreement with a number that merely could be one.

#### Scenario: Leading multiplier marker

- **WHEN** an offer titled `4x Continental TS860 205/55 R16 91H` is resolved
- **THEN** the resolved bundle count is 4

#### Scenario: Multiplier directly before the size

- **WHEN** an offer titled `Continental WinterContact 4x 205/55 R16` is resolved
- **THEN** the resolved bundle count is 4

#### Scenario: Explicit piece count marker

- **WHEN** an offer titled `Continental TS860 205/55 R16 (4 Stück)` is resolved
- **THEN** the resolved bundle count is 4

#### Scenario: Set vocabulary without a number

- **WHEN** an offer titled `Continental TS860 205/55 R16 Satz` is resolved for a specification whose desired quantity is 4
- **THEN** the resolved bundle count is 4, taken from the desired quantity

#### Scenario: Conflicting markers in one title

- **WHEN** an offer titled `2x Continental TS860 205/55 R16 (4 Stück)` is resolved
- **THEN** the verdict is unknown
- **AND** no count is reported

#### Scenario: Marker matching is case-insensitive

- **WHEN** an offer titled `4X CONTINENTAL TS860 205/55 R16` is resolved
- **THEN** the resolved bundle count is 4

#### Scenario: A model name is no quantity

- **WHEN** an offer titled `Insta360 X4 Actionkamera` is resolved for a specification with desired quantity 1
- **THEN** the resolved bundle count is 1

#### Scenario: A property of the goods is no quantity

- **WHEN** an offer titled `Kompaktkamera mit 10x Zoom` is resolved for a specification with desired quantity 1
- **THEN** the resolved bundle count is 1

#### Scenario: A count written with a hyphen

- **WHEN** an offer titled `2-er Satz Continental WinterContact 205/55 R16 91T` is resolved for a specification with desired quantity 4
- **THEN** the resolved bundle count is 2 and not the 4 of a set

#### Scenario: Tyres counted at the start of the title

- **WHEN** an offer titled `4 Winterreifen Continental TS870 205/55 R16` is resolved
- **THEN** the resolved bundle count is 4

#### Scenario: A number that belongs to the car

- **WHEN** an offer titled `VW Golf 4 Winterreifen 195/65 R15` is resolved
- **THEN** the 4 is not taken as a stated count

#### Scenario: Stock is no quantity

- **WHEN** an offer titled `Continental TS860 205/55 R16, 4 Stück verfügbar` is resolved for a specification with desired quantity 4
- **THEN** the verdict is unknown because no bundle marker is present

### Requirement: Threshold comparison basis

The system SHALL define exactly one rule for comparing a normalized offer against a specification's price threshold, and every surface that states what a product costs MUST use it.

When the threshold scope is per-unit, the comparison value MUST be the per-unit price. When the threshold scope is total, the comparison value MUST be **what has to be paid to get the desired quantity**: the price of the offer, times as often as it must be bought. Four single tyres cost four times the price of one. A set of four costs the whole set even where two tyres are wanted: half its price is one that nobody can pay, and an alert at that price is false.

Where a single item is wanted the two scopes mean the same, so an offer of two costs what the two cost under either.

An offer with the unknown verdict MUST NOT be compared against a threshold at all.

#### Scenario: Total-scope threshold against a matching bundle

- **WHEN** an offer priced at 498 € resolves to a bundle count of 4 and the specification wants 4 items with a total-scope threshold of 480 €
- **THEN** the comparison value is 498 € and the threshold is not met

#### Scenario: Total-scope threshold against a single-item offer

- **WHEN** an offer priced at 118 € resolves to a bundle count of 1 and the specification wants 4 items with a total-scope threshold of 480 €
- **THEN** the comparison value is 472 € and the threshold is met

#### Scenario: Total-scope threshold against a mismatched bundle

- **WHEN** an offer priced at 240 € resolves to a bundle count of 2 and the specification wants 4 items with a total-scope threshold of 480 €
- **THEN** the comparison value is 480 € and the threshold is met

#### Scenario: A bundle larger than the wanted quantity

- **WHEN** an offer priced at 370 € resolves to a bundle count of 4 and the specification wants 2 items with a total-scope threshold of 200 €
- **THEN** the comparison value is 370 €, not 185 €, and the threshold is not met

#### Scenario: Per-unit threshold

- **WHEN** an offer priced at 498 € resolves to a bundle count of 4 and the specification has a per-unit threshold of 120 €
- **THEN** the comparison value is 124.50 € and the threshold is not met

#### Scenario: Unknown verdict is never compared

- **WHEN** an offer resolves to the unknown verdict and the specification carries a threshold
- **THEN** no threshold comparison is performed and no alert-eligible result is produced
