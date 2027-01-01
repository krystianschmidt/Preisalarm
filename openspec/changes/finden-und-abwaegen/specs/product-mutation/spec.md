## ADDED Requirements

### Requirement: A product can be created by filling in a form

The system SHALL offer a form that creates a product without the conversation, and MUST use the same form for editing a product and for adjusting a proposal from the conversation.

Everything a product consists of can be set there. What is rarely needed is folded away. Every path MUST pass the same checks before anything is stored.

A refusal MUST name the field, mark it and put the cursor there. What was typed MUST stay.

#### Scenario: Created without a key

- **WHEN** no key for the language model is configured
- **THEN** a product can be created with the form, and a search for it is requested

#### Scenario: A field is wrong

- **WHEN** the form is sent with an amount that cannot be read
- **THEN** nothing is stored, the field is marked and focused, and everything typed is still there

#### Scenario: What a run will cost

- **WHEN** the user switches on a source or adds a search query
- **THEN** the form says how many searches a run will take, before it is saved

## REMOVED Requirements

### Requirement: Editing warns about the decisions it discards

**Reason**: An edit no longer discards any.
**Migration**: None.
