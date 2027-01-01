## ADDED Requirements

### Requirement: How messages arrive is set here

The system SHALL offer to set quiet hours and a way back to the application, and both MUST be off until somebody switches them on.

The address for the way back MUST be taken from the one the settings are open under, shown in full, and MUST be refused where every device takes it for itself, `localhost` for one: on the phone it leads nowhere. Before switching it on the screen MUST say that the address then passes through the notification server with every message. Only the address is stored, without a path.

Whether the phone reaches it can only be seen on the phone. The test message MUST therefore carry the same way back.

#### Scenario: Quiet hours switched on

- **WHEN** the user switches the quiet hours on
- **THEN** 22:00 to 07:00 applies until other times are saved

#### Scenario: Same beginning and end

- **WHEN** beginning and end are the same time
- **THEN** it is refused, because it could mean all day or never

#### Scenario: Address taken over

- **WHEN** the settings are open under `http://192.168.1.20:3000` and the way back is switched on
- **THEN** messages lead to that address, and the screen shows it

#### Scenario: Address of this device only

- **WHEN** the settings are open under `http://localhost:3000` and the way back is switched on
- **THEN** it is refused, and the screen says to open the page the way the phone reaches it

#### Scenario: Open under another address later

- **WHEN** an address is stored and the settings are open under a different one
- **THEN** the screen offers to use that one instead and changes nothing by itself
