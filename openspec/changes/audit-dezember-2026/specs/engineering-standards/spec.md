## ADDED Requirements

### Requirement: The checks run without being remembered

The system SHALL run its verification command, a production build and a build of the container image on every change to the main branch, and again on a regular schedule.

Work happens directly on that branch, so nothing else stands between a mistake and the next release. The schedule is there for the advisories: one becomes known without anybody touching the code, and a tree that was sound last month is not sound because nobody looked.

A release MUST NOT be published unless those checks have passed for exactly the state being released.

#### Scenario: Change on the main branch

- **WHEN** a commit reaches the main branch
- **THEN** verification, production build and image build run for it

#### Scenario: Advisory in an unchanged tree

- **WHEN** an advisory for a dependency is published and the code has not changed since
- **THEN** the next scheduled run fails

#### Scenario: Release from a broken state

- **WHEN** a version is tagged whose verification fails
- **THEN** no image is published for it

### Requirement: Installing runs no foreign code

The system SHALL install its dependencies without running their install scripts. Such a script runs with the rights of whoever installs, before anybody has looked at the package, and it is the usual way a compromised one takes hold.

Where a package needs a script to work, the exception MUST be named in the configuration with its reason. None does today: the database driver brings finished binaries for every platform.

A new version of a dependency MUST NOT be taken up before it has been public for a stated number of days. Compromised releases are usually found and withdrawn within that time.

#### Scenario: Fresh installation

- **WHEN** the dependencies are installed into an empty directory on a machine without a compiler and without Python
- **THEN** the installation succeeds, no install script has run, and the tests pass

#### Scenario: Release from this morning

- **WHEN** a dependency published a new version this morning
- **THEN** updating does not choose it

### Requirement: The working copy looks the same on every system

The system SHALL store and check out its text files with one kind of line ending, on every operating system. A shell script checked out with the other kind does not start in the container, and the format check reports files nobody has touched.

#### Scenario: Fresh clone on Windows

- **WHEN** the repository is cloned on Windows with the default settings and verified
- **THEN** the format check passes and the container's entrypoint starts
