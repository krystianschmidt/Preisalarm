# settings-view

## Purpose

What the interface may say about its own configuration and consumption.

Three of this system's capabilities are inert without a credential: searching,
notifying, and defining a product. Each absence is reported clearly by the
worker at startup — into a terminal a user of the web application never sees.
On screen the symptom is a product list that never changes, which looks exactly
like a market in which no price moved. Closing that gap is why this exists.

Two rules govern everything here, and both are about restraint rather than
display.

**Nothing derived from a credential value is shown**, not even a masked tail.
The notification topic is the only access control the notification service has,
and a rendered page hands whatever it contains to whoever is looking at it.

**Figures drawn from incomplete records are presented as floors.** The system
can count what its own runs spent and nothing else, so a total that looks like
a balance would invite spending against headroom that may not exist.

## Requirements
### Requirement: Configuration status is visible without a terminal

The system SHALL show, in the interface, whether each credential the system needs is configured.

Three of the system's capabilities are inert without a credential: searching without a search key, notifying without a notification topic, and defining a product without a model key. Each absence is already reported clearly — in the worker's startup output, which a user of the web application never sees. On screen the symptom is a product list that never changes, which looks exactly like a market in which no price moved.

The status MUST say what is missing and what stops working as a result, so the reader does not have to know which capability depends on which value.

#### Scenario: Missing search credential is visible

- **WHEN** no search credential is configured
- **THEN** the screen says so and states that runs will find nothing

#### Scenario: Missing notification topic is visible

- **WHEN** no notification topic is configured
- **THEN** the screen says so and states that reached targets will not be announced

#### Scenario: Missing model credential is visible

- **WHEN** no model credential is configured
- **THEN** the screen says so and states that products cannot be defined

#### Scenario: Configured credentials are shown as configured

- **WHEN** a credential is configured
- **THEN** the screen reports it as configured

### Requirement: No credential value reaches the screen

The system SHALL NOT render any part of a credential, and MUST NOT render anything derived from its value — no masked form, no trailing characters, no length, no fingerprint.

This is stricter than the usual convention of showing a masked tail, and the reason is specific: the notification topic is the **only** access control the notification service has. Anyone who learns it can read every price alert, which discloses what the user is shopping for and when. A tail of a self-chosen, memorable topic narrows a guess materially — and unlike a log line, a rendered page hands it to whoever is looking at the screen.

Whether a credential is *valid* is not a question this screen answers. Presence is what it reports; validity is established by a run, and the run record is where that shows.

The prohibition covers **everything delivered to the browser**, not only what is visible on the page. A server-rendered screen ships its prepared data alongside the markup, so a value can reach the client without ever being drawn — and a check that inspects only the static assets, or only the visible text, would report a clean result while the value travels in the response.

#### Scenario: Nothing derived from a value is displayed

- **WHEN** a configured credential is shown
- **THEN** neither the value, nor part of it, nor any figure derived from it appears

#### Scenario: Nothing reaches the client that is not drawn either

- **WHEN** the screen is delivered
- **THEN** no credential value appears anywhere in the response, including data sent alongside the markup

#### Scenario: Presence is not presented as validity

- **WHEN** a credential is reported as configured
- **THEN** the screen does not thereby claim that it works

### Requirement: One judgement of what counts as configured

The system SHALL use a single decision for whether a credential is configured, shared by the interface and by the worker's startup report.

Two implementations of "is this set" begin identical and drift: a whitespace-only value, an empty string, a placeholder left over from the example file. The consequence of drift is specific and bad — a screen reporting that everything is in order while the worker reports that nothing works, with no way for the reader to tell which is right.

#### Scenario: Interface and worker agree

- **WHEN** a credential is in a state either could judge differently — blank, whitespace, or absent
- **THEN** the interface and the worker's startup report reach the same conclusion about it

### Requirement: Search consumption is reported as a floor

The system SHALL show how many searches the recorded runs spent, together with how far back the records reach, and MUST NOT present a remaining allowance.

The figure is a lower bound by construction: searches are also spent by the manual capture script, and by any run from before runs were recorded. Presenting it as a balance would fold three unknowns into one confident sentence — an allowance taken from documentation this project has never verified, a reset date nobody has established, and a numerator that misses everything spent outside the worker. A user who trusts such a balance spends against headroom that may not exist, and finds out when searches start failing.

Reported as a floor it stays useful: if the floor alone exceeds the documented allowance, the schedule is certainly too tight.

The period the figure covers MUST be shown with it, because a sum over records means nothing without knowing how far back the records go.

#### Scenario: Spend is shown with its coverage

- **WHEN** runs have been recorded
- **THEN** the screen shows the searches they spent and the date from which runs have been recorded

#### Scenario: No remaining balance is claimed

- **WHEN** search consumption is displayed
- **THEN** no remaining allowance, quota bar or percentage is presented

#### Scenario: What the figure misses is stated

- **WHEN** search consumption is displayed
- **THEN** the screen states that searches spent outside recorded runs are not included

#### Scenario: Nothing recorded yet

- **WHEN** no run has been recorded
- **THEN** the screen says nothing has been recorded rather than showing a spend of zero

### Requirement: The screen reads and does not write

The system SHALL present configuration without offering to change it, and MUST state where each value is maintained.

Editing would mean accepting credentials over a request and writing them to disk from a request handler, for a single local user whose editor is already open at that file. The failure modes are worse than the convenience is good: a partial write, a value containing a newline, a file that no longer parses, and a running worker that keeps the old value because it read the file once at startup.

A control is therefore absent rather than present and inert.

#### Scenario: No editable control is offered

- **WHEN** the settings screen renders
- **THEN** no field, toggle or button offers to change a configured value

#### Scenario: Where to change it is stated

- **WHEN** a value is displayed
- **THEN** the screen names where it is maintained

### Requirement: The screen costs nothing to open

The system SHALL NOT make any metered request in order to render or verify configuration.

A "test this credential" action answers a question the screen was not asked and spends a search from an allowance the same screen is reporting on. Whether a credential works is answered by the next scheduled run, whose outcome is already recorded and displayed.

#### Scenario: Opening the screen spends nothing

- **WHEN** the settings screen is opened
- **THEN** no search or provider request is made

#### Scenario: No verification action offered

- **WHEN** a credential is shown as configured
- **THEN** no action is offered that would spend a metered request to check it
