# ui-shell

## Purpose

The persistent application frame — sidebar navigation with active-route highlighting, top bar, worker-status indicator, and the design tokens every screen draws on. Also covers the loading, empty and error presentation that each screen is required to have.

The database driver is a native module, so where data access may live is not a style preference: it decides which components can be interactive and what may cross between server and client.

## Requirements

### Requirement: Persistent application frame

The system SHALL present every screen inside a persistent frame consisting of a fixed-width sidebar and a main column with a top bar above scrollable content.

The sidebar MUST carry the product name and navigation entries for Dashboard, Produkte, Review, Alarme and Einstellungen. The top bar MUST show the current screen's title and a primary action for creating a new product that is present on every screen.

#### Scenario: Frame present on every screen

- **WHEN** any screen is rendered
- **THEN** the sidebar and top bar are present with the same structure and position

#### Scenario: Navigation reflects the active route

- **WHEN** the products screen is open
- **THEN** the Produkte navigation entry is marked active and the others are not

#### Scenario: Detail screen keeps its parent active

- **WHEN** a single product's detail screen is open
- **THEN** the Produkte navigation entry remains the active one

### Requirement: Navigation entries for unbuilt screens

The system SHALL show navigation entries for screens that do not exist yet without presenting them as working links, so the shell matches the intended final structure without misleading the user.

An entry whose screen is not built MUST be visibly distinguishable from an available one and MUST NOT navigate to a broken route.

The converse holds and is the failure this pairing exists to prevent: an entry whose screen **is** built MUST be navigable. An unavailable marking that outlives the screen it described is the same defect pointing the other way — it tells the user a working part of the system does not exist, and it is harder to notice, because nothing breaks.

#### Scenario: Unbuilt screen entry

- **WHEN** the sidebar renders an entry for a screen that is not yet implemented
- **THEN** the entry is visibly marked as unavailable
- **AND** activating it does not navigate to a missing route

#### Scenario: Built screen entry is navigable

- **WHEN** the sidebar renders an entry for a screen that exists
- **THEN** the entry navigates to it and carries no unavailable marking

### Requirement: Worker status indicator

The system SHALL display the background worker's state in the shell, so the user can tell whether the data on screen is being kept current.

The indicator MUST report only what the run records establish. It MUST NOT display a fabricated last-run time, and it MUST NOT display a next-run time: the schedule says when a *running* worker would next act, and nothing the shell can read establishes that a worker is running.

It MUST NOT assert that automatic search is inactive either. That was correct while no worker existed; a fixed string saying so is now shown while the worker is running, which is the same fabrication in the opposite direction — and harder to notice, because an understatement reads as caution rather than as a claim.

Where nothing is recorded, the indicator MUST say that nothing is recorded.

Where the last run failed or was interrupted, the indicator MUST say so rather than reporting only that a run happened. A run that spent its searches and failed every query is worse news than no run at all, and must not read as better.

The indicator reports one run out of however many exist, which is enough to notice a problem and not enough to understand one. It MUST therefore lead to where the recorded runs can be read. An indicator that reports a symptom and offers nowhere to look is the same dead end as an action that cannot be carried out.

That way in MUST NOT be offered where there is nothing behind it. When no run has been recorded, or the records cannot be read, the indicator states so and leads nowhere — a link from "nothing has run yet" to an empty screen is an offer with no content, and offering it is the same defect as withholding one that works.

#### Scenario: No run ever recorded

- **WHEN** the shell renders and no run has ever been recorded
- **THEN** the indicator states that nothing has run yet
- **AND** no invented "last checked" timestamp is shown

#### Scenario: Last run known

- **WHEN** a previous run has been recorded
- **THEN** the indicator shows when it happened

#### Scenario: Failed run visible

- **WHEN** the most recent recorded run ended with failures
- **THEN** the indicator says so rather than presenting it as a normal run

#### Scenario: Interrupted run visible

- **WHEN** the most recent recorded run was interrupted
- **THEN** the indicator says so, so a worker that stopped mid-run is not read as one that finished

#### Scenario: No next-run claim

- **WHEN** the indicator renders
- **THEN** it makes no statement about when the next run will happen

#### Scenario: The indicator leads to the records

- **WHEN** at least one run has been recorded
- **THEN** the indicator leads to where the recorded runs can be read

#### Scenario: No way in where there is nothing to see

- **WHEN** no run has been recorded, or the records cannot be read
- **THEN** the indicator offers no link

#### Scenario: Unreadable records do not break the shell

- **WHEN** the run records cannot be read
- **THEN** the indicator reports an unknown state and every screen still renders

### Requirement: The running version is visible

The system SHALL show on every screen which version of the program is running, in the sidebar, and on narrow screens, where the sidebar has no room for it, on the settings screen.

The version MUST come from the build itself. A build between two versions MUST name the last version, the number of changes since and its commit. A build that was given no version MUST say so instead of naming one.

#### Scenario: A released version

- **WHEN** the image was built for the tag `v0.1.0`
- **THEN** the sidebar and the settings show „Version 0.1.0“

#### Scenario: A build after a release

- **WHEN** the image was built three commits after `v0.1.0`
- **THEN** both show „Version 0.1.0 + 3 Änderungen“ with the commit

#### Scenario: No version given

- **WHEN** the program runs without a version written into its build
- **THEN** both show „Selbst gebaut“

### Requirement: Design tokens applied consistently

The system SHALL derive colours, typography, spacing and radii from the design handoff as shared theme values rather than as per-component literals, so that a token change takes effect everywhere.

Status presentation MUST use the defined badge tokens: active, target reached, paused, review, and in-definition.

#### Scenario: Status badge rendered from tokens

- **WHEN** a product with paused status is displayed
- **THEN** its badge uses the paused token's label and colours

#### Scenario: Token defined once

- **WHEN** the accent colour is changed in the theme
- **THEN** every surface using it changes without further edits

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

### Requirement: Database access confined to the server

The system SHALL access the database only from server-side code, because the database driver is a native module that cannot run in the browser or in an Edge runtime.

Any route or component tree that reads from the database MUST run in the Node runtime. No client-side component may import a module that reaches the database driver.

#### Scenario: Route reading from the database

- **WHEN** a route renders data read from the database
- **THEN** it executes in the Node runtime

#### Scenario: Interactive component needing data

- **WHEN** a client-side interactive component needs product data
- **THEN** it receives that data as serializable props from a server component rather than importing the database itself
