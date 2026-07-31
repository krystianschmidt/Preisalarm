> **No key, no quota, no schema.** Every state below is a row the pipeline could write; none needs a credential.
>
> **The point is the walk, not the seed.** Adding rows nobody looks at achieves nothing. After each state: `pnpm db:seed`, then open the screens that branch on it. That is the whole value.
>
> **A badly rendering state is the best outcome.** It stops this change and becomes its own — the rule from `duenne-teststellen`. Do not fix a screen here.
>
> **Order matters** only so a failure is attributable. One state, one walk, then the next.

## 1. Per-unit price target

- [x] 1.1 New product with `priceThreshold.scope: "per_unit"` and `quantity > 1` — a new one, because reinterpreting an existing history changes what it meant
- [x] 1.2 Give it price points, so the delta and the chart have something to render
- [x] 1.3 Walk: Dashboard, Produkte, Produktdetail. **Every amount must carry its unit**; this is the factor-of-four trap the invariants name
- [x] 1.4 Check the detail screen's „Preis gilt" and the chart's target line share the per-unit basis

## 2. Product without a target

- [x] 2.1 New product with no `priceThreshold` — tracked, never alerting, a documented state
- [x] 2.2 Walk: the dashboard's saving figure must now say it covers fewer products than exist
- [x] 2.3 Walk: the detail screen must read as „kein Ziel", not as a missing value — walked, it did not, and it was fixed here rather than deferred. `KeyFigure`'s price variant now **requires** an `emptyLabel`, because the view model knows why a value is absent and a component seeing a null can only guess. Three absences that all read „—" now read „kein Ziel" or „noch nicht gemessen". The list's target column too, same null, same reason
- [x] 2.4 Check the alert card offers removing a target it does not have without looking broken

## 3. Alerting off while tracking

- [x] 3.1 Set `alertsEnabled: false` on an **active** product — a paused one shows nothing new, since pausing already suppresses everything
- [x] 3.2 Walk: the detail screen's alert switch and whatever states the asymmetry
- [x] 3.3 Confirm nothing reads it as paused; the two are different answers to different questions

## 4. An alert with its full comparison

- [x] 4.1 Second alert row carrying `threshold_amount`, `threshold_scope`, `comparison_value` and `quantity`
- [x] 4.2 **Keep the existing alert without them** — both branches on screen at once is the point
- [x] 4.3 Give it a per-set or per-unit quantity so the unit label is exercised, not just the amount
- [x] 4.4 Walk `/alarme`: amount, target, delta and unit, next to the „nicht aufgezeichnet" entry
- [x] 4.5 Correct `docs/findings/alarme-screen.md`: this branch was never blocked by `NTFY_TOPIC`. Keep the delivery note, which still is

## 5. An interrupted run

- [x] 5.1 Run row with `outcome: "interrupted"`, no counts, alongside the completed one
- [x] 5.2 Make it the **most recent**, or the sidebar will show the completed one and the state stays unseen
- [x] 5.3 Walk: the sidebar must read „Lauf abgebrochen" in its worst tone, distinct from a run with failures
- [x] 5.4 Afterwards decide which run should be newest in the committed seed — the failure state is more useful to see daily than a clean one

## 6. Say what was produced

- [x] 6.1 Extend the seed's printed summary with each new state, in terms checkable against a screen
- [x] 6.2 Update `docs/findings/test-coverage.md`: the `src/components/**` exclusion's justification should say what the walk now reaches
- [x] 6.3 Record any state that turned out unreachable or badly rendered — as a finding, not as a fix

## 7. Close out

- [x] 7.1 `pnpm verify`
- [x] 7.2 `pnpm build`
- [x] 7.3 `pnpm db:seed` once more and walk all six screens end to end
- [x] 7.4 `openspec validate seed-schwere-zustaende --type change --strict`
