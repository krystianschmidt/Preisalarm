> **No API key needed, and no quota spent.** The screen only reads, and the seed already writes one alert to render from.
>
> **The one thing that must not be got wrong** is the threshold. Showing the product's current target beside an old alert is free, looks right, and becomes a lie the first time anyone edits a target — on the screen whose entire purpose is being trustworthy about the past.

## 1. Record why it fired

- [x] 1.1 Add nullable `threshold_amount` (minor units) and `threshold_scope` to `alerts`, mirroring how the product's threshold is already lifted — **plus `comparison_value` and `quantity`**, which the two above turned out not to be sufficient without; see design.md
- [x] 1.2 Run `pnpm db:generate` and `pnpm db:migrate`; both processes read this table, so restart anything running
- [x] 1.3 Record both in `recordAlert` from the threshold the decision actually used — not re-read from the product afterwards
- [x] 1.4 Do **not** backfill existing rows; absent must stay absent
- [x] 1.5 Test that the recorded threshold survives a later edit of the product's target
- [x] 1.6 Confirm the cascade still removes alerts with their product, now that the row is wider

## 2. The view model

- [x] 2.1 Add `src/lib/view/alerts.ts` building entries server-side; components render prepared data
- [x] 2.2 Join the price point for the triggering price, merchant and URL, and the product for title and quantity — **quantity comes from the alert row instead**, for the same reason as the threshold
- [x] 2.3 Render the amount with what it covers, never bare — a set price and a per-item price differ by a factor of four
- [x] 2.4 Compute the delta against the **stored** threshold, and only when there is one
- [x] 2.5 An entry without a stored threshold shows the price alone and says the target of the time was not recorded
- [x] 2.6 Group into Heute / Diese Woche / Älter server-side, from a moment the page supplies — no clock read during render
- [x] 2.7 Newest first within each group
- [x] 2.8 Test grouping at the boundaries, the missing-threshold branch, and that an edited product target does not change a past entry

## 3. The screen

- [x] 3.1 Add `app/alarme/page.tsx` with `runtime = "nodejs"` and `dynamic = "force-dynamic"`
- [x] 3.2 Group headings, one row per alert: product, triggering price, threshold, delta, merchant, time, channel
- [x] 3.3 Link the product; link the offer when the price point carries a URL
- [x] 3.4 Name the channel and claim nothing about receipt — no tick, no „zugestellt"
- [x] 3.5 Make no statement about whether the offer still stands; that would need a fresh request
- [x] 3.6 Empty state „Noch keine Alarme ausgelöst" as a state, not an empty list
- [x] 3.7 Error state consistent with the other screens
- [x] 3.8 Add `app/alarme/loading.tsx` matching the other screens' skeletons

## 4. Wiring it in

- [x] 4.1 Enable the sidebar's Alarme entry; it is currently marked unavailable
- [x] 4.2 Check whether the dashboard's „Zuletzt erreichte Ziele" section should link here — **no**, and the reason is recorded at the section: a reached target and a sent alert are different facts
- [x] 4.3 Leave the Einstellungen entry unavailable — it is still unbuilt

## 5. Close out

- [x] 5.1 Run `pnpm verify`
- [x] 5.2 Run `pnpm build` — the server/client boundary is not lint-enforced and surfaces here
- [x] 5.3 Seed and look at `/alarme`: the seeded alert has no stored threshold, so the unknown-target branch is on screen from the first run
- [x] 5.4 Record in `docs/findings/` what the screen deliberately does not claim, and why
- [x] 5.5 Update `CLAUDE.md`: alerts are visible, the threshold is recorded with them, and why it is not read from the product
- [x] 5.6 Run `openspec validate alarme-screen --type change --strict`
