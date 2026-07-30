> **No API key, no search quota.** The screen only reads, and its most important state — credentials missing — is the state this machine is already in.
>
> **The one thing that must not be got wrong** is rendering a secret. Not a mask, not a tail, not a length. The ntfy topic is the *only* access control ntfy has, and unlike a log line a rendered page hands it to whoever is looking at the screen. Check the built client bundle for the values themselves, the way `ki-definitionschat` did.
>
> **Second trap:** the consumption figure is a floor. Presented as a balance it invites spending against headroom that does not exist, and the mistake only surfaces when searches start failing.

## 1. One judgement of "configured"

- [ ] 1.1 Extract the per-credential configured-or-missing predicate out of `describeStartup` so the screen and the worker share it
- [ ] 1.2 `describeStartup`'s existing tests must pass untouched — otherwise the extraction changed behaviour
- [ ] 1.3 Treat a whitespace-only value as missing, as the worker already does; test it explicitly, since that is where two implementations would first drift
- [ ] 1.4 The shared part is the decision, not the German console line

## 2. What the runs add up to

- [ ] 2.1 Aggregate `searches_used` over recorded runs, plus the count of runs it covers
- [ ] 2.2 Return the earliest recorded run's date — the figure is meaningless without the period
- [ ] 2.3 Ignore rows with no counts (open or interrupted runs contribute nothing, not zero)
- [ ] 2.4 Test the empty case: no runs is "nothing recorded", never a spend of 0

## 3. The view model

- [ ] 3.1 `src/lib/view/settings.ts`, server-side; components render prepared data
- [ ] 3.2 Per credential: configured or missing, plus what stops working while it is missing
- [ ] 3.3 **No value, no mask, no tail, no length, no hash** — presence is the whole of it
- [ ] 3.4 Schedule, search region and database location, each with where it is maintained
- [ ] 3.5 Consumption as a floor, with the period and an explicit note about what it misses
- [ ] 3.6 Never compute a remainder or a percentage against the documented allowance
- [ ] 3.7 Test that no credential value appears anywhere in the produced view model, given values planted in the env
- [ ] 3.8 Test the missing, configured and nothing-recorded branches

## 4. The screen

- [ ] 4.1 `app/einstellungen/page.tsx` with `runtime = "nodejs"` and `dynamic = "force-dynamic"`
- [ ] 4.2 No editable control anywhere — absent, not present and inert
- [ ] 4.3 No action that would spend a metered request to verify anything
- [ ] 4.4 A missing credential reads as a consequence („keine Suche findet statt"), not as a bare field name
- [ ] 4.5 Error state consistent with the other screens
- [ ] 4.6 `app/einstellungen/loading.tsx` matching the others

## 5. Wiring and close out

- [ ] 5.1 Sidebar entry becomes available; onboarding stays unavailable
- [ ] 5.2 `pnpm verify`
- [ ] 5.3 `pnpm build`
- [ ] 5.4 Grep the built client bundle for the actual `.env` values — not the variable names, which appear legitimately in help text; that false alarm has already happened once
- [ ] 5.5 `pnpm db:seed`, then look at the screen: this machine has no credentials, so the missing branch is the one on screen
- [ ] 5.6 Record in `docs/findings/`: the screen reports the app process's environment, not a separately started worker's, and why the consumption figure is a floor
- [ ] 5.7 Update `CLAUDE.md`: what the settings screen shows, and the no-mask rule with its reason
- [ ] 5.8 Check `.env.example` still matches what the screen names
- [ ] 5.9 `openspec validate einstellungen-screen --type change --strict`
