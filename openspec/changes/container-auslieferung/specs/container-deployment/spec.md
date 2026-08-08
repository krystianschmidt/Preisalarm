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

### Requirement: Writes work under the deployment's own address

The system SHALL accept its write operations when reached under the address the operator assigned, including through a reverse proxy that terminates a different host name.

The entire write path is server actions, and a server action is rejected when its origin does not match the host the application believes it has. Under a self-assigned URL this produces the worst available failure: every screen loads, every save fails, and nothing names the cause. The permitted addresses MUST therefore be configurable from outside the image.

A rejected write MUST be reported in a way that names the origin mismatch as the cause, rather than presenting a generic failure.

#### Scenario: Saving works behind a reverse proxy

- **WHEN** the application is reached through a reverse proxy under an operator-assigned host name that has been configured as permitted
- **THEN** creating, editing, pausing and deleting a product succeed

#### Scenario: An unconfigured origin says what is wrong

- **WHEN** a write arrives from a host name that has not been configured as permitted
- **THEN** the rejection is reported as an origin mismatch naming the received host, not as an unspecified error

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

#### Scenario: The compose file names variables, not values

- **WHEN** the delivered compose file is read
- **THEN** it references configuration by variable name and carries no value the recipient must remember to replace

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
