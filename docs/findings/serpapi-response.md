# SerpApi Google Shopping — response findings

> ## ⚠ STATUS: NOT YET VERIFIED
>
> **No live response has been captured.** Everything below is still the
> *hypothesis* taken from `docs/preisalarm-tool-implementierungsplan.md`
> Phase 2, which states that its field mapping is an assumption.
>
> `src/lib/search/serpapi.ts` currently encodes exactly this hypothesis.
> Until the capture runs, no claim on this page is evidence of anything.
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
> Requires `SERPAPI_KEY` in `.env`. Budget: at most 6 live searches
> (~6 % of the monthly free allowance).

---

## Assumed field mapping (unverified)

| `RawOffer` field | Assumed source field | Assumed guarantee | Verified? |
|---|---|---|---|
| `title` | `title` | always present | ☐ |
| `rawTitle` | `title` | always present | ☐ |
| `price` | `extracted_price` | numeric, sometimes absent | ☐ |
| `currency` | `currency` | sometimes absent | ☐ |
| `merchant` | `source` | sometimes absent | ☐ |
| `url` | `product_link`, falling back to `link` | at least one present | ☐ |
| `thumbnail` | `thumbnail` | sometimes absent | ☐ |

The results container is assumed to be `shopping_results`. The client raises a
validation error when it is absent without an explicit zero-result marker —
that error firing on a live call is the signal this table is wrong.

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
  `uncertain`-Quote: sie sagt, wie groß die Review-Warteschlange im Betrieb
  tatsächlich wird.
- Prüfen, ob die Preis-Plausibilitätsgrenzen (`MIN_PLAUSIBLE_FACTOR = 0.15`,
  `MAX_PLAUSIBLE_FACTOR = 5`) passen. Beide sind geraten — es gab keine Daten,
  an denen man sie hätte kalibrieren können.
- Titelformate sammeln, die der Korpus nicht vorhergesehen hat, und als
  Testfälle nachtragen.
- **Die `uncertain`-Quote der Pipeline messen.** `runPipeline` liefert sie im
  Lauf-Bericht (`reviewItemsCreated`). Diese Zahl entscheidet, wie groß die
  Review-Warteschlange im Betrieb tatsächlich wird — und ob der LLM-Check
  davorgeschaltet werden muss oder nicht. Bisher rein geraten.
- **Prüfen, ob Angebots-URLs stabil sind.** Davon hängt die Deduplizierung an
  *zwei* Stellen ab: `matches` und die Review-Warteschlange. Tragen die URLs
  wechselnde Tokens, degradieren beide gleichzeitig auf gar keine
  Deduplizierung.
- **Die Attribut-Matcher gegenprüfen** (`src/lib/match/attributes.ts`). Die
  Saison-Synonyme (`M+S`, `Alpin`, `Blizzak`, `UltraGrip` …) und die
  Größenformate sind samt und sonders ausgedacht. Interessant ist vor allem,
  wie oft `detectSeason` bei echten Titeln `null` liefert — jedes `null` ist
  eine verpasste Ablehnung.

## Observations to record after capture

Answer each against the real payload:

1. Which fields are present on **every** result, and which are missing on at
   least one? That split becomes the guaranteed/optional classification.
2. Does `extracted_price` exist, and is it always numeric when `price` is a
   display string?
3. What does `source` actually contain — a merchant name, a domain, something
   else?
4. Are prices quoted per item or per set for tyre listings, and how is that
   signalled? Feed every distinct phrasing into
   `docs/findings/price-unit-patterns.md`.
5. Are there duplicate offers for the same merchant + product?
6. Does the plan name any field that does not exist in the response?
