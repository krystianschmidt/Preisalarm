## MODIFIED Requirements

### Requirement: Every screen presents loading, empty and error states

The system SHALL define what each screen shows while its data loads, when there is no data, and when data cannot be read — none of these may render as a blank surface or an unhandled error.

Loading, empty, ready and error states MUST be mutually exclusive. A failed read MUST NOT be represented by a valid-looking empty collection, zero count or null data value from which the screen derives a claim about stored data.

The empty state MUST explain what to do next rather than only stating that nothing is present. Empty-state copy and actions MUST appear only after the relevant read completed successfully and established that no data exists.

When data cannot be read, the persistent frame and inline error MUST remain available, but data-derived counts, empty-state claims, empty-state actions and collection controls MUST NOT be shown.

#### Scenario: Data still loading

- **WHEN** a screen's data has not yet resolved
- **THEN** a skeleton placeholder matching the eventual layout is shown

#### Scenario: No products tracked at all

- **WHEN** no products exist after a successful read
- **THEN** the screen explains how to add the first one and offers the action to do so

#### Scenario: Successful empty collection

- **WHEN** a collection read completes successfully and returns no records
- **THEN** the screen shows its defined empty state rather than an error

#### Scenario: Data cannot be read

- **WHEN** reading from the database fails
- **THEN** the screen shows an inline error explaining that data could not be loaded
- **AND** the frame remains usable rather than the whole page failing
- **AND** no zero count, empty-state claim, empty-state action or collection control is derived from fallback data

#### Scenario: Failed count remains unknown

- **WHEN** a screen normally shows a count derived from its loaded collection and that read fails
- **THEN** the header identifies the data as not loaded rather than displaying zero or stating that nothing was recorded
