# SerpApi Google Shopping — response findings

> ## ⚠ STATUS: NOT YET VERIFIED
>
> **No live response has been captured.** Since December 2026 the mapping
> follows the provider's documentation instead of the plan's guess:
> [results](https://serpapi.com/shopping-results),
> [parameters](https://serpapi.com/google-shopping-api),
> [errors and empty answers](https://serpapi.com/api-status-and-error-codes).
> Better evidence than a hypothesis, and still not an answer this account has
> received. German titles in particular have never been seen.
>
> **To complete this document**, run change `verify-serp-and-price-unit`
> tasks 3.3–3.6 and 4.1–4.3:
>
> ```
> pnpm capture:serp "Winterreifen 205/55 R16 Continental" serp-winterreifen-continental.json
> pnpm capture:serp "Winterreifen 205/55 R16"             serp-winterreifen-generic.json
> pnpm capture:serp "Sony WH-1000XM5"                     serp-sony-xm5.json
> ```
>
> Requires `SERPAPI_KEY` in `.env`. Budget: at most 6 live searches, of the 250
> a month and 50 an hour that the [free plan](https://serpapi.com/pricing)
> allows.

---

## Documented field mapping (not yet seen live)

| `RawOffer` field | Source field | What is documented or assumed | Seen? |
|---|---|---|---|
| `title`, `rawTitle` | `title` | always present | ☐ |
| `price` | `extracted_price` | a number; may be missing | ☐ |
| `currency` | read out of `price`, the display text | there is no field of its own | ☐ |
| `merchant` | `source` | may be missing | ☐ |
| `url` | `product_link`, then `link` | only `http(s)` is kept | ☐ |
| `thumbnail` | `thumbnail` | may be missing | ☐ |
| `secondHand` | `second_hand_condition` | „used“ or „refurbished“, otherwise missing | ☐ |
| `monthlyRate` | `installment.extracted_price` | a rate when it equals `extracted_price` | ☐ |

**`product_link` is Google's page for the product, not the merchant's.** Several
merchants of one product therefore share it. Within a run an offer is identified
by merchant *and* address; by address alone the second merchant used to be
dropped, however much cheaper.

The results container is `shopping_results`. The client raises a validation
error when it is absent without a statement that nothing was found. That error
on a live call is the signal that this table is wrong.

## Failed, empty, or used up

| What comes back | What it means here |
|---|---|
| `error` under `search_metadata.status: "Success"`, or `total_results: 0` | The search worked and found nothing: zero offers, no failure |
| `error` under any other status | Failure, with the provider's text |
| Status 429, text about the monthly searches | Allowance used up |
| Status 429, any other text | Throttled for the hour; the month is not used up |

Until December 2026 the first row was treated as a failure and the last one as
an exhausted month.

## Capture log

| Date | Query | Fixture | Results | Quota after |
|---|---|---|---|---|
| — | *nothing captured yet* | — | — | — |

## Auch der Filter wartet auf diese Erfassung

`src/lib/match/filter.ts` entscheidet, ob ein Angebot zur Spezifikation passt —
getestet ausschließlich gegen **handgeschriebene** Angebote in
`fixtures/offers/`. Kein einziger echter Händlertitel ist je durch ihn
gelaufen.

Nach der ersten Erfassung deshalb zusätzlich:

- Jedes echte Angebot durch `classifyOffer` schicken und die Verdikte
  durchsehen. Interessant sind nicht die klaren Fälle, sondern die
  `uncertain`-Quote: Sie steht im Laufbericht als `reviewItemsCreated` und
  sagt, wie groß die Review-Warteschlange im Betrieb wird. Bisher rein geraten.
- Prüfen, ob die Preis-Plausibilitätsgrenzen (`MIN_PLAUSIBLE_FACTOR = 0.15`,
  `MAX_PLAUSIBLE_FACTOR = 5`) passen. Beide sind geraten — es gab keine Daten,
  an denen man sie hätte kalibrieren können.
- Titelformate sammeln, die der Korpus nicht vorhergesehen hat, und als
  Testfälle nachtragen.
- **Prüfen, ob Angebots-URLs stabil sind.** Davon hängt an *zwei* Stellen ab,
  ob dasselbe Angebot wiedererkannt wird: `matches` und die
  Review-Warteschlange. Tragen die URLs wechselnde Tokens, versagen beide
  gleichzeitig.
- **Die Attribut-Matcher gegenprüfen** (`src/lib/match/attributes.ts`). Die
  Saison-Synonyme (`M+S`, `Alpin`, `Blizzak`, `UltraGrip` …) und die
  Größenformate sind ausgedacht. Zwei Zahlen zählen: wie oft ein Titel die
  Größe **nicht** nennt, denn jeder solche Titel ist eine Frage an den Nutzer,
  und wie oft die Saison nicht erkannt wird, denn das ist eine verpasste
  Ablehnung.

## Observations to record after capture

Answer each against the real payload:

1. Which fields are present on **every** result, and which are missing on at
   least one? That split becomes the guaranteed/optional classification.
2. Is `extracted_price` always numeric when `price` is a display string, and
   does that text always carry a currency sign?
3. What does `source` actually contain — a merchant name, a domain, something
   else?
4. Are prices quoted per item or per set for tyre listings, and how is that
   signalled? Feed every distinct phrasing into
   `docs/findings/price-unit-patterns.md`.
5. How often do several merchants share one `product_link`, and does the same
   merchant appear twice?
6. Does the plan name any field that does not exist in the response?
