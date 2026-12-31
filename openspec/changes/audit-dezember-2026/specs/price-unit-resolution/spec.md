## MODIFIED Requirements

### Requirement: Bundle count detection from offer titles

The system SHALL determine how many items an offer's price covers by examining the offer title for explicit bundle markers, using deterministic pattern matching with no model involvement.

Detection MUST recognise the German and international bundle phrasings, at minimum: a leading or trailing multiplier (`4x`, `4 x`, `x4`), an explicit piece count (`4 Stück`, `4 Stk`, `4er Pack`), and set vocabulary (`Satz`, `Set`, `Komplettsatz`). Matching MUST be case-insensitive, with one exception: a capital `X` before a number is a model name (`BMW X5`).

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

#### Scenario: Stock is no quantity

- **WHEN** an offer titled `Continental TS860 205/55 R16, 4 Stück verfügbar` is resolved for a specification with desired quantity 4
- **THEN** the verdict is unknown because no bundle marker is present
