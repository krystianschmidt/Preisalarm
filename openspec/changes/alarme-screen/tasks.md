> **No API key needed, and no quota spent.** The screen only reads, and the seed already writes one alert to render from.
>
> **The one thing that must not be got wrong** is the threshold. Showing the product's current target beside an old alert is free, looks right, and becomes a lie the first time anyone edits a target — on the screen whose entire purpose is being trustworthy about the past.

## 1. Record why it fired

- [ ] 1.1 Add nullable `threshold_amount` (minor units) and `threshold_scope` to `alerts`, mirroring how the product's threshold is already lifted
- [ ] 1.2 Run `pnpm db:generate` and `pnpm db:migrate`; both processes read this table, so restart anything running
- [ ] 1.3 Record both in `recordAlert` from the threshold the decision actually used — not re-read from the product afterwards
- [ ] 1.4 Do **not** backfill existing rows; absent must stay absent
- [ ] 1.5 Test that the recorded threshold survives a later edit of the product's target
- [ ] 1.6 Confirm the cascade still removes alerts with their product, now that the row is wider

## 2. The view model

- [ ] 2.1 Add `src/lib/view/alerts.ts` building entries server-side; components render prepared data
- [ ] 2.2 Join the price point for the triggering price, merchant and URL, and the product for title and quantity
- [ ] 2.3 Render the amount with what it covers, never bare — a set price and a per-item price differ by a factor of four
- [ ] 2.4 Compute the delta against the **stored** threshold, and only when there is one
- [ ] 2.5 An entry without a stored threshold shows the price alone and says the target of the time was not recorded
- [ ] 2.6 Group into Heute / Diese Woche / Älter server-side, from a moment the page supplies — no clock read during render
- [ ] 2.7 Newest first within each group
- [ ] 2.8 Test grouping at the boundaries, the missing-threshold branch, and that an edited product target does not change a past entry

## 3. The screen

- [ ] 3.1 Add `app/alarme/page.tsx` with `runtime = "nodejs"` and `dynamic = "force-dynamic"`
- [ ] 3.2 Group headings, one row per alert: product, triggering price, threshold, delta, merchant, time, channel
- [ ] 3.3 Link the product; link the offer when the price point carries a URL
- [ ] 3.4 Name the channel and claim nothing about receipt — no tick, no „zugestellt"
- [ ] 3.5 Make no statement about whether the offer still stands; that would need a fresh request
- [ ] 3.6 Empty state „Noch keine Alarme ausgelöst" as a state, not an empty list
- [ ] 3.7 Error state consistent with the other screens
- [ ] 3.8 Add `app/alarme/loading.tsx` matching the other screens' skeletons

## 4. Wiring it in

- [ ] 4.1 Enable the sidebar's Alarme entry; it is currently marked unavailable
- [ ] 4.2 Check whether the dashboard's „Zuletzt erreichte Ziele" section should link here
- [ ] 4.3 Leave the Einstellungen entry unavailable — it is still unbuilt

## 5. Close out

- [ ] 5.1 Run `pnpm verify`
- [ ] 5.2 Run `pnpm build` — the server/client boundary is not lint-enforced and surfaces here
- [ ] 5.3 Seed and look at `/alarme`: the seeded alert has no stored threshold, so the unknown-target branch is on screen from the first run
- [ ] 5.4 Record in `docs/findings/` what the screen deliberately does not claim, and why
- [ ] 5.5 Update `CLAUDE.md`: alerts are visible, the threshold is recorded with them, and why it is not read from the product
- [ ] 5.6 Run `openspec validate alarme-screen --type change --strict`
