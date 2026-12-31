## ADDED Requirements

### Requirement: The system is deliverable without a development environment

The system SHALL be installable and operable from a published container image and a compose file alone, without the recipient installing a runtime, a package manager, a compiler toolchain, or running any project command.

The recipient's task is supplying credentials and a URL. Every step beyond that is the delivery's problem, not theirs. A published image also means the recipient never compiles the native database module — a compilation failure on their host is a failure they cannot diagnose and the author cannot see.

#### Scenario: Deployment needs only configuration

- **WHEN** a recipient deploys the stack on a host that has only a container runtime
- **THEN** the system starts after they supply configuration values, with no command executed inside or outside the containers

#### Scenario: The target host compiles nothing

- **WHEN** the image is pulled for a supported processor architecture
- **THEN** it already contains the built native database module for that architecture

#### Scenario: An image that does not start is not published

- **WHEN** the image is built for a processor architecture
- **THEN** the migration, the worker and the web application each start once inside it as the user they will run as, and the build fails if one of them does not

#### Scenario: An unsupported architecture fails at pull, not at runtime

- **WHEN** the image is pulled on an architecture it was not built for
- **THEN** the failure occurs at pull time and names the architecture, rather than starting a container that fails later

### Requirement: Application and worker stay separate processes

The system SHALL run the web application and the worker as separate processes in the delivered deployment.

The worker is separate so that price checking does not depend on a request lifecycle. Packaging must not quietly undo that: a single process that serves pages and runs the schedule reintroduces exactly the coupling the architecture rejects, and it also merges two logs that are read for different reasons.

Both processes SHALL come from the same image, so the two can never be at different versions against one database.

#### Scenario: Each process is separately visible and restartable

- **WHEN** the stack is running
- **THEN** the web application and the worker appear as separate services with separate logs and separate restart behaviour

#### Scenario: Only the service that can be asked reports its health

- **WHEN** the stack is running
- **THEN** a health state is reported for the web application, and none for the worker or the migration, which have no address to ask

#### Scenario: One image serves both

- **WHEN** the deployment is updated to a new version
- **THEN** the web application and the worker are updated together and cannot run at different versions

### Requirement: The schema is applied before anything uses the database

The system SHALL bring the database schema up to date automatically, before the web application serves a request and before the worker opens a run, on both first start and every subsequent start.

An installation step the recipient must remember is an installation step that gets skipped, and the symptom of a skipped migration is a crash with a missing table. The same rule makes an update safe: pulling a newer image applies its own schema change without instruction.

Migration SHALL be ordered before the other processes rather than raced with them, and a failed migration MUST prevent the dependent processes from starting rather than letting them run against a schema that is not there.

#### Scenario: First start creates the schema

- **WHEN** the stack starts against an empty volume
- **THEN** the schema is created and the web application then shows the onboarding path for an empty installation

#### Scenario: Update applies its own schema change

- **WHEN** a newer image version containing a schema change is deployed over an existing volume
- **THEN** the pending migration is applied at start without any command from the recipient

#### Scenario: A failed migration stops the stack

- **WHEN** migration fails
- **THEN** the web application and the worker do not start, and the failure is reported

### Requirement: The database lives where its locking holds

The system SHALL keep the database file on storage where the two processes' file locking and write-ahead logging behave as SQLite requires, and the deployment MUST NOT default to sharing it through a host filesystem bridge.

Both processes coordinate through the database file. Write-ahead logging and its shared-memory locking depend on the filesystem honouring locks; a bridged host directory is where that assumption quietly fails, and the failure surfaces as intermittent lock errors rather than as a configuration error.

Because the data is then not a file the recipient can copy from their own filesystem, the delivery MUST document how to back it up and how to restore it.

#### Scenario: Both processes share one location

- **WHEN** the stack runs
- **THEN** the web application and the worker read and write the same database on storage local to the host

#### Scenario: Backing up is documented

- **WHEN** a recipient wants a copy of their data
- **THEN** the delivery describes how to obtain and restore one

#### Scenario: The documented backup finds the data under any stack name

- **WHEN** the documented commands are run against a stack deployed under a name of the recipient's choosing
- **THEN** they reach the volume the stack uses, rather than creating and saving an empty one of the same name

### Requirement: The application answers under its own addresses and no others

The system SHALL serve its pages and accept its write operations when reached under an address that belongs to the installation, including through a reverse proxy that terminates a different host name. An IP address, a machine name without a dot and a `.local` name belong to it without configuration. Every other name SHALL have to be configured, and that configuration MUST take effect when the container starts, without rebuilding the image.

Nobody signs in, so the browser of anyone who can reach the application may do everything its operator may. A foreign web page can use such a browser in two ways: by posting to this address, which the request's origin gives away, and by making its own name point here, which nothing gives away except the name. An unknown name MUST therefore be refused for reading as well as for writing.

A request can carry several names: the one it was sent to, and those a reverse proxy passed on. A script in a foreign page can write the second kind itself. Every name in a request MUST therefore belong to the installation, and none may vouch for another. No path is exempt, and nothing that can be read from the published image may lead past this.

A refusal MUST name the received address and the setting it belongs in, both to the person at the browser and in the log. The failure this replaces was the worst available: every screen loaded, every save failed, and nothing named the cause. What is configured MUST appear in the log only, because the page being kept out reads the refusal as well.

Where a reverse proxy hides the name the browser used, the application cannot tell a foreign one. The delivery MUST say that such a proxy has to serve the application under its own name only.

This is not access control, and the delivery MUST NOT describe it as such: whoever reaches the address directly is not kept out.

#### Scenario: Saving works behind a reverse proxy

- **WHEN** the application is reached through a reverse proxy under an operator-assigned host name that has been configured
- **THEN** creating, editing, pausing and deleting a product succeed

#### Scenario: Saving works behind a proxy that hides the name

- **WHEN** the reverse proxy passes on its own internal name instead of the one the browser used, and the browser's address has been configured
- **THEN** writes succeed

#### Scenario: A home network needs no configuration

- **WHEN** the application is reached under the host's IP address or bare machine name
- **THEN** pages load and writes succeed without any configured address

#### Scenario: An unconfigured name says what is wrong

- **WHEN** a request arrives under a host name with a dot that has not been configured
- **THEN** it is refused, and the refusal names that host and the setting to enter it in

#### Scenario: A foreign page cannot write

- **WHEN** a write arrives whose origin is neither the address it was sent to nor a configured one
- **THEN** it is refused, nothing is changed, and the interface shows the reason instead of a generic failure

#### Scenario: A foreign name pointed at the installation reads nothing

- **WHEN** a foreign web page has made its own host name resolve to the installation and requests a page through a visitor's browser
- **THEN** the request is refused although its origin and its host agree

#### Scenario: A forged forwarded name opens nothing

- **WHEN** a request arrives under a foreign name and carries a configured or a local one as the forwarded name
- **THEN** it is refused, for reading as well as for writing

#### Scenario: The proxy's own name counts too

- **WHEN** a reverse proxy passes on the configured name but calls the application by another one with a dot in it that is not configured
- **THEN** the request is refused, and the refusal names that other one

#### Scenario: The published image gives nobody a way in

- **WHEN** a request under a foreign name carries an identifier read from the published image
- **THEN** it is refused, and an image in which it would be answered fails to build

#### Scenario: A refusal does not tell what would be accepted

- **WHEN** a request is refused for its address
- **THEN** the answer names the received address and the setting, and only the log lists the configured names

### Requirement: The schedule runs in a configured time zone

The system SHALL interpret the worker schedule in a time zone supplied as configuration, and default to a stated one rather than to whatever the container image happens to carry.

A schedule of six in the morning is an instruction about the operator's morning. A container's default clock is not their clock, so an unconfigured deployment runs at an hour nobody chose — and, because nothing fails, nobody notices except as results appearing at an odd time.

#### Scenario: Configured time zone governs the schedule

- **WHEN** a time zone is configured and the schedule names an hour
- **THEN** the run starts at that hour in that time zone

#### Scenario: The effective time zone is reported at startup

- **WHEN** the worker starts
- **THEN** its startup output states the schedule together with the time zone it is interpreted in

### Requirement: Credentials are supplied at run time and never built in

The system SHALL take every credential from the runtime environment. No credential, notification topic, or database content may be contained in the published image or in any file committed alongside the compose file.

A published image is world-readable in practice and cannot be recalled once pulled. The notification topic is included deliberately: it is the notification service's only access control, so it is a credential regardless of how it looks.

#### Scenario: The published image carries no secrets

- **WHEN** the published image is inspected
- **THEN** it contains no credential value, no notification topic, and no database file

#### Scenario: A service receives only the credentials it uses

- **WHEN** the stack is running
- **THEN** the migration holds no credential, the worker does not hold the definition chat's, and the web application learns of the search key and the notification topic only whether they are set

#### Scenario: The compose file names variables, not values

- **WHEN** the delivered compose file is read
- **THEN** it references configuration by variable name and carries no value the recipient must remember to replace

### Requirement: A service can do no more than its work needs

The system SHALL run every service of the stack as an unprivileged user, without Linux capabilities and without a way to gain any. Its file system SHALL be read-only except for the volume holding the database and a temporary directory that does not outlive the container, and the program files MUST NOT be writable by the user that runs them.

The application answers on the network and has no sign-in. What gets in through a flaw must not be able to alter the program and stay.

#### Scenario: The program cannot be changed from inside

- **WHEN** a process in a running container tries to write to one of the application's files
- **THEN** the write fails

#### Scenario: Every service runs under these limits

- **WHEN** the stack is started
- **THEN** the migration, the web application and the worker do their work without an error about a file they could not write

### Requirement: The delivery states what it does not protect

The system SHALL document that it has no authentication and that anyone able to reach its address can read all data and create, edit and delete products.

This was an acceptable property of a tool reachable only from its own machine. Assigning it a network address changes who can reach it without changing anything visible in the interface, so the delivery has to say so; a recipient who exposes it further does so knowingly or not at all.

The delivery MUST NOT claim protection it does not implement, and MUST state where protection would have to be added instead.

#### Scenario: The absence of authentication is stated

- **WHEN** a recipient reads the deployment documentation
- **THEN** it states that the application has no authentication and what that means for a network address

#### Scenario: No protection is implied

- **WHEN** the deployment documentation describes reaching the application under a URL
- **THEN** it does not describe or imply any access restriction that the system does not implement

### Requirement: An unclean stop does not require manual repair

The system SHALL return to normal operation after the worker's container is stopped without a chance to shut down cleanly, without the recipient editing the database.

Restart policies, host reboots and out-of-memory kills make an unclean stop ordinary rather than exceptional in a delivered deployment. Any recovery that requires opening the database is a recovery the recipient cannot perform, and its symptom — price checking silently never resuming while the interface looks healthy — is one they will not attribute to the right cause.

#### Scenario: Worker resumes after being killed

- **WHEN** the worker's container is terminated without a clean shutdown and is then restarted
- **THEN** the worker starts, takes ownership, and returns to its schedule

#### Scenario: Host restart resumes the stack

- **WHEN** the host is restarted while the stack is running
- **THEN** the stack comes back up and the worker resumes its schedule
