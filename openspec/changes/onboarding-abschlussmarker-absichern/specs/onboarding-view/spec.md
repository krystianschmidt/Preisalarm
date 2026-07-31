## MODIFIED Requirements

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
