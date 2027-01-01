## ADDED Requirements

### Requirement: The application can be put on the home screen

The system SHALL provide what a phone needs to put it on the home screen like an application: a name, icons in the sizes asked for, and a start page that opens without the browser's bars.

Everything for it MUST come from the application itself. The content policy allows nothing else, and the phone asks without a person being there to notice a refusal.

#### Scenario: Put on the home screen

- **WHEN** the page is added to the home screen of a phone
- **THEN** it appears there with its own name and icon, and opens at the start page

#### Scenario: Icons are delivered

- **WHEN** a running installation is checked
- **THEN** every icon the description names is answered with a picture

### Requirement: The interface uses the reader's words

The system SHALL name its parts by what they do for the reader, and MUST NOT use a word on a screen that only a developer knows.

What searches in the background is „der Suchdienst“, and one pass of it „ein Suchlauf“. Log lines and documents may use other words: they have other readers.

#### Scenario: Nothing is running

- **WHEN** no worker has reported for three minutes
- **THEN** the screen says that the „Suchdienst“ has not been heard from

### Requirement: Typing on a phone does not move the page

The system SHALL show what is typed on a narrow screen in a size at which the phone does not enlarge the page.

Below sixteen pixels some phones zoom into a field as soon as it is touched and do not zoom out again, and the rest of the page is out of sight.

#### Scenario: Field touched

- **WHEN** a field is touched on a phone
- **THEN** the page keeps its size
