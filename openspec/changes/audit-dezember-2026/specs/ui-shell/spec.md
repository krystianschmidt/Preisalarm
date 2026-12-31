## MODIFIED Requirements

### Requirement: Persistent application frame

The system SHALL present every screen inside a persistent frame consisting of a fixed-width sidebar and a main column with a top bar above scrollable content.

The sidebar MUST carry the product name and navigation entries for Dashboard, Produkte, Review, Alarme and Einstellungen. The top bar MUST show the current screen's title and a primary action for creating a new product that is present on every screen.

Both MUST stay in view while the content scrolls. A product with twenty offers fills several screens, and the way to every other page would be above the first of them.

#### Scenario: Frame present on every screen

- **WHEN** any screen is rendered
- **THEN** the sidebar and top bar are present with the same structure and position

#### Scenario: Navigation reflects the active route

- **WHEN** the products screen is open
- **THEN** the Produkte navigation entry is marked active and the others are not

#### Scenario: Detail screen keeps its parent active

- **WHEN** a single product's detail screen is open
- **THEN** the Produkte navigation entry remains the active one

#### Scenario: Scrolled to the end of a long page

- **WHEN** a page is longer than the window and the user scrolls to its end
- **THEN** the navigation and the last run are still in view

### Requirement: Every screen presents loading, empty and error states

The system SHALL define what each screen shows while its data loads, when there is no data, and when data cannot be read — none of these may render as a blank surface or an unhandled error.

Loading, empty, ready and error states MUST be mutually exclusive. A failed read MUST NOT be represented by a valid-looking empty collection, zero count or null data value from which the screen derives a claim about stored data.

A placeholder MUST name the screen it stands for. The title of another screen, shown until the data is there, reads as having landed in the wrong place.

The empty state MUST explain what to do next rather than only stating that nothing is present. Empty-state copy and actions MUST appear only after the relevant read completed successfully and established that no data exists.

When data cannot be read, the persistent frame and inline error MUST remain available, but data-derived counts, empty-state claims, empty-state actions and collection controls MUST NOT be shown.

What no screen anticipated — a failure while rendering, an address that does not exist — MUST be answered in German and inside the frame as well. The framework's own pages are English and lead nowhere. An unexpected failure MUST carry the identifier under which the server's output names its cause, because the cause itself is withheld from the browser.

Texts MUST be written for the person using the application. A command to run or a file to edit in the source tree means nothing to somebody who was handed a finished image.

#### Scenario: Data still loading

- **WHEN** a screen's data has not yet resolved
- **THEN** a skeleton placeholder matching the eventual layout is shown

#### Scenario: Placeholder of the right screen

- **WHEN** the review screen is loading
- **THEN** its title reads „Review“ and not that of another screen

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

#### Scenario: Unexpected failure

- **WHEN** rendering a screen fails in a way it did not anticipate
- **THEN** a German message appears inside the frame, with the identifier of the failure and a way to try again

#### Scenario: Address that does not exist

- **WHEN** an address is requested for which there is no screen
- **THEN** a German not-found page appears inside the frame, with a way back

## ADDED Requirements

### Requirement: Every screen names itself

The system SHALL give every screen a document title of its own, and the application an icon. Tabs, history entries and bookmarks are told apart by nothing else.

A product's screen MUST carry the product's name.

#### Scenario: Two tabs

- **WHEN** the product list and the review queue are open in two tabs
- **THEN** the tabs carry different titles, both naming the application

#### Scenario: Product screen

- **WHEN** a product's detail screen is open
- **THEN** its document title contains the product's name

### Requirement: The review entry says how many questions wait

The system SHALL show at the „Review“ navigation entry how many questions wait for an answer. The pipeline withholds a price until its question is answered, and somebody who does not know that a question exists never answers it.

The number MUST be the one the review screen and the dashboard state. It MUST be readable as a count of open questions for somebody who hears the entry instead of seeing it.

Nothing waiting and a count that could not be read both show no number. A zero in the second case would claim that everything is answered.

#### Scenario: Questions wait

- **WHEN** questions are open
- **THEN** the entry carries their number on every screen, the same one the review screen states

#### Scenario: Question answered

- **WHEN** the user answers a question, or takes an answer back
- **THEN** the number at the entry follows without the page being reloaded

#### Scenario: Nothing waits

- **WHEN** no question is open
- **THEN** the entry carries no number

#### Scenario: Count cannot be read

- **WHEN** reading the open questions fails
- **THEN** the entry carries no number and every screen still renders

### Requirement: The frame is as current as the page in it

The system SHALL bring what the frame reports up to date whenever the user moves to another screen. The frame stays in place while the page inside it changes, so without this a tab left open shows an earlier run and an earlier count beside prices measured since.

#### Scenario: Run in the background

- **WHEN** a run ends while a screen is open and the user then moves to another one
- **THEN** the sidebar reports that run

### Requirement: Texts from outside keep to their place

The system SHALL keep every screen within the width of the window, whatever length a title, a merchant's name, an error message or a pasted link has.

These texts are written elsewhere. The first real titles were up to a thousand pixels long, and one of them widened the list of offers until the specification beside it was out of sight. A column that takes a share of the width MUST NOT grow with its content; what does not fit is cut off or wrapped.

#### Scenario: Title wider than its column

- **WHEN** an offer's title is wider than the list it stands in
- **THEN** the title is cut off and the columns beside it stay where they are

#### Scenario: A long word without a space

- **WHEN** a link of several hundred characters is sent in the definition chat
- **THEN** it wraps within its message

#### Scenario: Price and unit in a narrow column

- **WHEN** a price and its unit do not fit beside each other
- **THEN** the unit moves below the price, and neither is cut off

### Requirement: A page cannot be used from another one

The system SHALL answer every request with headers that forbid embedding its pages in another page, restrict scripts and other content to its own origin, and keep its addresses from the shops it links to.

Nobody signs in here. A foreign page that laid this one invisibly over itself could have a visitor's click land on „Endgültig löschen“, and the browser would carry it out with everything the visitor may do.

These headers MUST NOT demand an encrypted connection. The application is served over plain HTTP in a home network, where that demand keeps every script and style from loading. Whoever puts a proxy with a certificate in front of it adds that demand there.

#### Scenario: Embedding refused

- **WHEN** another page embeds a screen of this application in a frame
- **THEN** the browser refuses to show it

#### Scenario: Every kind of answer carries them

- **WHEN** a page, a script file, the icon or a refusal is delivered
- **THEN** the answer carries the headers

#### Scenario: Usable over plain HTTP

- **WHEN** the application is opened under `http://` in the local network
- **THEN** its scripts and styles load and every control works
