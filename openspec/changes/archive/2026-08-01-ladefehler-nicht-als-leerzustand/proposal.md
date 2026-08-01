## Why

Four database-backed overview screens turn a read failure into an empty collection before rendering. They therefore show an inline error beside claims such as “0 überwacht”, “Alles geprüft”, “Noch keine Alarme” or “Nichts aufgezeichnet” — reassuring statements that the failed read did not establish.

The shell already requires loading, empty and error states, but it does not require them to be mutually exclusive. Making that distinction explicit now prevents the same sentinel-value pattern from spreading to later screens and gives failures the same honesty already required of missing prices, interrupted runs and partial dashboard figures.

## What Changes

- Make a successfully loaded empty result and a failed read distinct page states; a failure MUST NOT be represented by an empty array, zero count or otherwise valid-looking fallback data.
- On the products, review, alarms and run-history screens, render the error state without data-derived counts, empty-state copy, empty-state actions or collection controls that imply the read succeeded.
- Preserve the usable application frame and a clear inline error when a read fails.
- Keep genuine empty states unchanged after a successful read: first-product guidance, “Alles geprüft”, no-alert history and no-run history remain useful only when their underlying query completed.
- Cover the distinction with deterministic tests and a rendered production-page check using a deliberately failing local database boundary; no live provider call is involved.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ui-shell`: Strengthen the application-wide loading/empty/error contract so error, empty and ready states are mutually exclusive and failed reads cannot produce data-derived counts or empty-state claims.

## Impact

- **Pages:** `app/produkte/page.tsx`, `app/review/page.tsx`, `app/alarme/page.tsx` and `app/laeufe/page.tsx`; dashboard, settings and product detail provide existing correct patterns and should remain unchanged.
- **Shared presentation:** a small typed server-side load result may replace parallel nullable-data/error variables so an error cannot carry fallback collection data.
- **Tests:** state-transition tests plus production HTML checks for at least the four affected pages; the suite remains network-blocked.
- **Data and dependencies:** no schema change, migration, dependency, API key, search request or external-system change.
