## 1. Typed read outcome

- [ ] 1.1 Add focused tests for a generic server-side load helper returning ready data unchanged
- [ ] 1.2 Add focused tests for thrown `Error` values and non-`Error` values becoming an error result without fallback data
- [ ] 1.3 Implement the discriminated `ready` / `error` result under `src/lib/view/` so the error variant cannot carry collection data or counts
- [ ] 1.4 Run the helper tests and TypeScript before converting a page

## 2. Products and review pages

- [ ] 2.1 Convert the products page from an empty-array fallback to the typed read outcome
- [ ] 2.2 Make the products error header neutral and suppress filters, “0 überwacht”, the first-product empty state and table content on failure
- [ ] 2.3 Preserve the products page's successful empty, filtered-empty and populated branches unchanged
- [ ] 2.4 Convert the review page from its synthetic `EMPTY` queue to the typed read outcome
- [ ] 2.5 Make the review error header neutral and suppress “0 offen”, “Alles geprüft”, open sections and the answered list on failure
- [ ] 2.6 Preserve the review page's successfully empty, grouped, individual and answered branches unchanged

## 3. Alarm and run-history pages

- [ ] 3.1 Convert the alarms page from an empty-array fallback to the typed read outcome
- [ ] 3.2 Make the alarms error header neutral and suppress “0 gemeldet”, the no-alert empty state and grouped history on failure
- [ ] 3.3 Preserve genuine empty and populated alarm history after successful reads
- [ ] 3.4 Convert the run-history page from parallel nullable-view/error state to the typed read outcome
- [ ] 3.5 Make the run-history error header neutral and suppress “Nichts aufgezeichnet”, the no-run empty state, recurrence and entries on failure
- [ ] 3.6 Preserve genuine no-run, recurring-failure and populated-history rendering after successful reads

## 4. Rendered regression tests

- [ ] 4.1 Add a server-render test harness that makes the database boundary throw a fixed non-secret error and renders async page output without network access
- [ ] 4.2 Assert the products failure markup contains the error and neutral header but no zero count, filters or first-product claim
- [ ] 4.3 Assert the review failure markup contains the error and neutral header but no zero count, “Alles geprüft” or answered section
- [ ] 4.4 Assert the alarms failure markup contains the error and neutral header but no zero count or no-alert claim
- [ ] 4.5 Assert the run-history failure markup contains the error and neutral header but no “Nichts aufgezeichnet” or no-run claim
- [ ] 4.6 Add or retain successful-empty assertions proving that a completed zero-row read still renders each page's real empty state
- [ ] 4.7 Run the focused load-helper and page-render tests together

## 5. Evidence and documentation

- [ ] 5.1 Add a findings note recording the four former error/empty contradictions, the chosen state model and the retained genuine empty states
- [ ] 5.2 Update `CLAUDE.md` with the rule that a failed read never supplies fallback domain data or a derived zero/empty claim
- [ ] 5.3 Run `pnpm db:seed` and inspect the four successful routes to confirm ordinary populated rendering did not change
- [ ] 5.4 Run `pnpm build`, start the production server with `DATABASE_URL` pointing to a temporary directory, fetch all four affected routes and verify error markers are present while false empty markers are absent; terminate the server in `finally`
- [ ] 5.5 Run coverage and update `docs/findings/test-coverage.md` with the dated totals and any materially changed thin spot
- [ ] 5.6 Run `pnpm verify`, `git diff --check` and strict OpenSpec validation for the change
