## ADDED Requirements

### Requirement: A push to the main branch reaches the server on its own

The system SHALL publish every state of the main branch that passes its checks, without a manual step on the server. The server MUST NOT have to be reachable from outside for this: it asks for the current version, nothing calls it. The application has no sign-in, so a way in that exists only for updates would open far more than updates.

An image MUST be named after the last commit that changed anything in it. What belongs to the image SHALL be read from where the image build itself reads it, so that the two cannot disagree.

#### Scenario: The application changes

- **WHEN** a commit that changes the application is pushed and passes its checks
- **THEN** an image is built from it, and the published compose file names exactly that image

#### Scenario: Only texts change

- **WHEN** a pushed commit changes nothing that is part of the image or of the stack
- **THEN** no image is built, the published compose file stays as it is, and the server restarts nothing

#### Scenario: Checks fail

- **WHEN** a pushed state fails a check
- **THEN** no image is published for it and the server keeps the version it has

#### Scenario: A change is taken back

- **WHEN** a commit is reverted and pushed
- **THEN** the earlier behaviour reaches the server by the same way

### Requirement: The server only gets what has run

The system SHALL start the stack from the very compose file the server would get before publishing it: first the version published last, with data in it, and then the new one over that data.

A new version that works on an empty database says little about an update. What fails in an update is the schema change meeting existing rows, and on the server those rows are the user's own.

#### Scenario: The new version cannot take over the data

- **WHEN** the schema change of the new version fails on a database of the published one
- **THEN** the new version is not published

#### Scenario: A page does not work

- **WHEN** a page of the new version does not answer, cannot read its database, or shows a credential
- **THEN** the new version is not published

#### Scenario: The stack answers to a foreign name

- **WHEN** the new version answers a request under a name it was not configured for
- **THEN** the new version is not published

#### Scenario: A copy cannot be put back

- **WHEN** a copy made by the new version does not bring the data back by the documented steps
- **THEN** the new version is not published

#### Scenario: The published version is the broken one

- **WHEN** the version published last does not start
- **THEN** the new one is tested without it, so that a fault does not hold up its own correction

### Requirement: The server's compose file is derived, not maintained

The system SHALL generate the server's compose file from the delivered one and a file that holds nothing but the differences. A second complete file would drift, and the drift would show on the server first.

#### Scenario: A service changes

- **WHEN** a service is changed in the delivered compose file
- **THEN** the server's version carries the change without a second edit

### Requirement: On the server only the reverse proxy leads to the application

The server's version of the stack SHALL publish no port on the host. It MUST refuse to start without the name it is served under and without a folder for its data, and MUST NOT create that folder itself: an empty folder at a mistyped path looks like a fresh installation.

#### Scenario: Reached without the reverse proxy

- **WHEN** someone in the network calls the server's address on the application's port
- **THEN** nothing answers there

#### Scenario: The folder does not exist

- **WHEN** the configured data folder is missing
- **THEN** the start fails and names the folder
