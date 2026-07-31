## Why

The first-run path currently starts on an empty dashboard whose only useful action can fail because the model credential is missing, while missing search and notification configuration remains discoverable only if the user already knows to open Settings. The result is a convincingly empty system in which “nothing happened” can mean either “nothing is configured” or “no price moved”.

The design handoff already reserves an onboarding screen for this gap. It should now be built against the rules the product has learned since the mockup: credential values never reach the browser, presence is not validity, opening a screen spends no provider quota, and a control is offered only where it can do what it promises.

## What Changes

- Add a three-step first-run screen that explains category-based tracking, reports the configuration needed for definition/search/notification, and leads into the first product definition.
- Enter onboarding automatically while there are no products and first-run onboarding has not been skipped or completed; remember that decision so returning users are not trapped in a loop.
- Reuse the existing configuration-presence judgement and show only variable names, maintenance location, consequences, and presence — never values, masked fragments, inferred validity, or provider-backed “tests”.
- Replace the mockup's browser-side secret fields with instructions for maintaining `.env` and a free local refresh of the reported presence state.
- Pre-fill the existing AI definition flow with a concrete example when model configuration is present; where it is absent, state why product definition cannot start and offer no dead start control.
- Keep every onboarding step skippable. Skipping leads to the real empty dashboard, whose existing empty state remains the way back into product creation.
- Add loading, unreadable-state, navigation, and completion behavior without making any live model, search, or notification request merely by opening onboarding.

## Capabilities

### New Capabilities

- `onboarding-view`: First-run detection, the three-step onboarding experience, safe configuration guidance, skipping/completion, and the handoff into the first product definition.

### Modified Capabilities

None. Existing dashboard, settings, shell, and definition behavior is reused rather than given a second meaning.

## Impact

- New onboarding route and client stepper under `app/`, rendered inside the existing application shell.
- A small server-side first-run decision and persisted non-secret completion marker.
- Reuse or extraction of configuration-status view data from `src/lib/view/settings.ts` and the existing `isConfigured` decision.
- A supported way for the product-definition route to accept an onboarding example without automatically sending it or spending model quota.
- Tests for first-run routing/state, secret absence, configuration branches, step navigation, and prefill behavior; no test or render path may make a live provider call.
