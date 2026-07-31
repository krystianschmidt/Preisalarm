# onboarding-view

## Purpose

What a truly unused installation explains and establishes before it becomes the
ordinary empty product. Onboarding makes missing configuration visible without
turning the browser into a secret editor, and prepares the first product without
spending provider quota or claiming work that has not happened.

## Requirements

### Requirement: An unused installation has a deliberate first screen

The system SHALL lead an installation with no products into onboarding before presenting the ordinary empty dashboard, unless onboarding was already skipped or completed.

This decision MUST be made from readable product state and the remembered onboarding decision. A database failure is not evidence that there are no products and MUST NOT be disguised as first use.

#### Scenario: First visit with no products

- **WHEN** the dashboard is requested, no product exists, and onboarding has never been skipped or completed
- **THEN** the onboarding screen is shown

#### Scenario: A returning empty installation is not trapped

- **WHEN** no product exists but onboarding was previously skipped or completed
- **THEN** the ordinary empty dashboard is shown

#### Scenario: Existing product means onboarding is unnecessary

- **WHEN** at least one product exists
- **THEN** the dashboard is shown without forcing onboarding, whether or not a completion marker is available

#### Scenario: An unreadable database is not first use

- **WHEN** product state cannot be read
- **THEN** the dashboard's read failure is shown rather than redirecting to onboarding

### Requirement: Onboarding explains the product before asking for setup

The system SHALL begin by explaining that a tracked product can be a specification for a category rather than a fixed SKU, that the definition dialog asks until the specification is complete, and that uncertain offers are reviewed rather than decided silently.

The explanation MUST be concise enough to remain a first step, not a second copy of the product documentation.

#### Scenario: First step states the differentiator

- **WHEN** onboarding opens
- **THEN** its first step explains category specifications, guided definition, and review instead of guessing

#### Scenario: Explanation requires no configured provider

- **WHEN** onboarding opens with every credential absent
- **THEN** the first step remains fully readable and usable

### Requirement: Configuration guidance reveals status and no secret

The system SHALL report whether search, notification, and product-definition configuration is present, using the same presence judgement as the Settings screen and worker startup report.

For each missing value it MUST state the variable name, where it is maintained, and what remains inoperative. It MUST NOT deliver any credential value or anything derived from one to the browser, including a mask, tail, length, or fingerprint. Presence MUST NOT be described as validity.

The screen SHALL direct the user to maintain values in `.env`; it MUST NOT accept or write credentials through the web application.

#### Scenario: Missing values explain their consequences

- **WHEN** one or more required credentials are absent
- **THEN** the configuration step names each absent variable and the capability that remains inoperative

#### Scenario: Present value is only reported as present

- **WHEN** a credential contains a non-blank value
- **THEN** it is reported as present without claiming that the provider accepts it

#### Scenario: No secret reaches the browser

- **WHEN** the configuration step is delivered with realistic credential values in the environment
- **THEN** neither those values nor any value-derived representation appears in rendered or serialized client data

#### Scenario: Onboarding does not edit environment files

- **WHEN** the user follows the configuration step
- **THEN** no field or action offers to save a credential from the browser

#### Scenario: Configuration can be re-read for free

- **WHEN** the user has changed `.env` and asks the screen to read status again
- **THEN** the page refreshes its local presence judgement without making a model, search, or notification request

### Requirement: Progress is explicit and every step can be left

The system SHALL present onboarding as three ordered steps with the current position visible, allow movement back from later steps, and allow the entire flow to be skipped from every step.

Skipping MUST lead to the real dashboard and remember the decision. It MUST NOT fabricate a configured or completed product state.

#### Scenario: Position is visible

- **WHEN** any onboarding step is displayed
- **THEN** the screen states its step number out of three and shows the same position in its progress indicator

#### Scenario: Moving back preserves the flow

- **WHEN** the user moves back from the configuration or first-product step
- **THEN** the preceding onboarding step is shown

#### Scenario: Skip is always available

- **WHEN** the user is on any of the three steps
- **THEN** an action is available to leave onboarding for the dashboard

#### Scenario: Skip does not recur on refresh

- **WHEN** onboarding is skipped and the empty dashboard is later requested again
- **THEN** onboarding is not forced again

### Requirement: The first product handoff prepares but does not act

The system SHALL hand the final step into the existing AI definition flow with a concrete category example prepared as editable input.

The handoff MUST NOT submit the example automatically. Opening onboarding, advancing through it, or arriving at the definition screen MUST spend no model quota; only the user's existing send action may begin a model turn.

Where model configuration is absent, the final step MUST explain that definition cannot start and MUST NOT offer a start control that leads to an unusable action.

#### Scenario: Example arrives as a draft

- **WHEN** model configuration is present and the user chooses the first-product example
- **THEN** the product-definition screen opens with the example in its editable input and with no conversation turn sent

#### Scenario: Example can be changed before spending quota

- **WHEN** the pre-filled definition screen opens
- **THEN** the user can edit or replace the example before choosing to send it

#### Scenario: Missing model configuration has no dead start action

- **WHEN** the model credential is absent on the first-product step
- **THEN** the screen explains where to configure it and offers no action that purports to start definition

#### Scenario: Search and notification do not block definition

- **WHEN** model configuration is present but search or notification configuration is absent
- **THEN** product definition remains available and the missing downstream consequences remain stated

### Requirement: Completion is remembered at a consequence boundary

The system SHALL remember onboarding as complete when the user skips it or successfully creates a product, not merely when the user views the last step.

A failed or abandoned definition MUST NOT be treated as a completed product. Once completion is remembered, deleting the last product MUST NOT restart onboarding.

The remembered decision SHALL be a browser-local, server-readable marker available across the application. It MUST be long-lived, HTTP-only, and same-site, and only the application's explicit completion value SHALL count as completed. An absent, unrelated, or malformed value is not evidence of completion.

#### Scenario: Successful first product completes onboarding

- **WHEN** a product is created successfully from the definition flow
- **THEN** onboarding is remembered as complete

#### Scenario: Failed definition does not claim completion

- **WHEN** the definition turn fails or no product is created
- **THEN** the system does not record completion on the grounds of that attempt

#### Scenario: Deleting every product does not become first use

- **WHEN** onboarding was completed and the user later deletes the last product
- **THEN** the dashboard shows its ordinary empty state without forcing onboarding again

#### Scenario: Skip is persisted before leaving onboarding

- **WHEN** the user skips onboarding
- **THEN** completion is recorded before navigation returns to the dashboard

#### Scenario: Only the owned completion value counts

- **WHEN** the completion marker is absent or contains any value other than the application's explicit completion value
- **THEN** the system does not treat that marker as completed onboarding

#### Scenario: Completion survives ordinary return visits

- **WHEN** completion is recorded and the browser later requests any application route
- **THEN** the server can read the same long-lived, HTTP-only, same-site completion decision

### Requirement: Reading onboarding has no external effect

The system SHALL render and navigate onboarding without making any metered or externally visible request.

No step may test a credential, send a notification, call the model, or start a search. The screen reports local presence and prepares an action; it does not perform the capabilities it describes.

#### Scenario: Opening all three steps costs nothing

- **WHEN** the user opens onboarding and visits each step without sending the definition draft
- **THEN** no provider request is made and no notification is sent

#### Scenario: Tests cannot reach a provider

- **WHEN** the onboarding test suite exercises every configuration and navigation branch
- **THEN** it completes under the project's global network prohibition
