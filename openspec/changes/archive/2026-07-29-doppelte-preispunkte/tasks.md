> **No API key needed.** The pipeline suite injects the search function, and `pnpm review:check` runs the real code path against the real database with an injected provider.
>
> **The measurement is the acceptance test.** `pnpm review:check` prints `3 Preispunkt(e)` today for one offer. When it prints `1`, this change is done — everything else is how it got there.

## 1. Measure it first

- [x] 1.1 Run `pnpm db:seed && pnpm review:check` and record the current output, so the fix has a before to point at
- [x] 1.2 Confirm from the run summary that `matchesRecorded` also overstates — one row written, one per occurrence counted

## 2. One measurement per offer per run

- [x] 2.1 Give `runPipelineForProduct` a per-product-run set of keys for offers already recorded
- [x] 2.2 Key on `url`; fall back to `merchant|rawTitle` when there is none
- [x] 2.3 Consult it in `handleOffer` on the accept path, **after** classification — a skipped repeat is still an offer that was seen and classified
- [x] 2.4 Keep the set scoped to one product's run; it is not an identity that outlives the loop
- [x] 2.5 Leave the review path alone — an uncertain offer already deduplicates through the open-question rule

## 3. A summary that is true

- [x] 3.1 Add `duplicatesSkipped` to `RunSummary` and merge it like the other counts
- [x] 3.2 Set `outcome.match` only when the match is written for the first time this run, so `matchesRecorded` counts rows and not occurrences
- [x] 3.3 Print the skip count in `formatSummary` when it is non-zero, and say what a high number means for the query set
- [x] 3.4 Test `formatSummary` for the new line, including that it stays absent at zero

## 4. Tests

- [x] 4.1 Two queries returning the same offer produce **one** price point
- [x] 4.2 Two queries returning the same offer report **one** match, not two
- [x] 4.3 The skipped repeat is counted in `duplicatesSkipped`
- [x] 4.4 Two different offers in one run still produce two price points
- [x] 4.5 A URL-less offer returned twice produces one price point
- [x] 4.6 Two URL-less offers with different titles still produce two
- [x] 4.7 The same offer on two **separate** runs still produces two price points — the append-only rule must survive this change
- [x] 4.8 A repeat still counts in `offersSeen`; it was seen and classified

## 5. Close out

- [x] 5.1 Update `pnpm review:check` to assert exactly one price point, and remove the note explaining the duplication
- [x] 5.2 Run `pnpm db:seed && pnpm review:check` and confirm it now prints 1
- [x] 5.3 Run `pnpm verify`
- [x] 5.4 Update `docs/findings/review-warteschlange.md`, where this is recorded as an open pre-existing observation
- [x] 5.5 Update `CLAUDE.md`: one price point per offer per run, and why it is not a database constraint
- [x] 5.6 Run `openspec validate doppelte-preispunkte --type change --strict`
