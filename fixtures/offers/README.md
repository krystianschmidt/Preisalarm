# Offer corpus — SYNTHETIC

Every offer here is **hand-written**. No live SerpApi response has been
captured yet, so nothing in this directory reflects how merchants actually
format titles.

**Green tests against this corpus prove less than they look like they prove.**
The first real capture should be replayed through `classifyOffer` and the
disagreements examined — see `docs/findings/serpapi-response.md`.

Keep this strictly separate from `fixtures/*.json`, which are real, unmodified
provider responses (none exist yet), and from `fixtures/titles/`, which
exercises price-unit resolution rather than matching.

## What the entries are chosen for

A filter is trivially right on `Sony WH-1000XM5` versus `Winterreifen`. It
earns its keep on the near-misses:

- **Adjacent sizes** — `205/60 R16` and `205/55 R17` against a `205/55 R16`
  specification. This is where a truncated or sloppy token rule fails.
- **Formatting variants** — `205/55R16` without a space, which a
  boundary-based rule would miss.
- **Wrong season** — summer tyres in the right size.
- **Neighbouring product categories** — rims and wheel bags listed with
  tyre-like titles.
- **Accessories** — a valve cap at a few euros, the case the price
  plausibility rule exists for.
- **Known false rejections** — a title mentioning a competitor brand
  (`passend für Continental-Felgen`), marked as such. These document a limit,
  not a bug to fix by loosening the rule.
