## ADDED Requirements

### Requirement: The shell shows what the worker reports

The system SHALL display the background worker's state in the shell, as the worker itself reported it.

The indicator MUST distinguish: searching, waiting for the next search with its time, stopped, not heard from since a given time, never seen, and unknown. A next search MUST only be named while the worker is reporting: computed from a schedule it would be a claim about a process that may have stopped days ago.

Where the last run failed or was interrupted, the indicator MUST say so. It MUST lead to the recorded runs, and MUST NOT offer that way where nothing is recorded.

While something is being searched, the page MUST bring itself up to date.

#### Scenario: Waiting

- **WHEN** the worker reported within the last three minutes and is idle
- **THEN** the indicator names the time of the next search

#### Scenario: Searching

- **WHEN** a run is in progress
- **THEN** the indicator says so, and the page shows the result without being reloaded

#### Scenario: Not heard from

- **WHEN** the worker's last report is older than three minutes and it did not sign off
- **THEN** the indicator says since when it has not been heard from, and names no next search

#### Scenario: Stopped

- **WHEN** the worker signed off
- **THEN** the indicator says that it was stopped and when

#### Scenario: Never seen

- **WHEN** no worker has ever reported
- **THEN** the indicator says so

#### Scenario: Failed run visible

- **WHEN** the most recent recorded run ended with failures or was interrupted
- **THEN** the indicator says so rather than presenting it as a normal run

#### Scenario: Unreadable records do not break the shell

- **WHEN** the records cannot be read
- **THEN** the indicator reports an unknown state and every screen still renders

### Requirement: The application is usable on a phone

The system SHALL be usable at a width of 390 pixels. The notification arrives on a phone, and tapping it leads here.

No page may be wider than the window. The navigation MUST be reachable with the thumb and MUST stay in view, and so MUST the worker's state.

#### Scenario: No sideways scrolling

- **WHEN** any page is opened at a width of 390 pixels
- **THEN** the page is not wider than the window

#### Scenario: Navigation at the bottom

- **WHEN** the window is narrow
- **THEN** the navigation is at the bottom edge with the same entries as in the sidebar

## REMOVED Requirements

### Requirement: Worker status indicator

**Reason**: It could only report the last recorded run, because nothing said whether a worker was running. Now the worker does.
**Migration**: „The shell shows what the worker reports“ keeps its rules about failed runs, unreadable records and the way to the run history.
