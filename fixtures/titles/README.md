# Title corpus — SYNTHETIC

Every title in this directory is **hand-written**, not captured from a
provider. It exists to exercise the bundle-marker rules in
`src/lib/price/unit.ts` across forms that a single captured response would not
happen to contain.

Keep this strictly separate from `fixtures/*.json`, which are real, unmodified
SerpApi responses and must never be hand-edited.

- `bundle-markers.json` — titles that MUST resolve, with the expected outcome.
- `negative-markers.json` — titles containing `NxM` patterns and other
  technical numbers that MUST NOT be read as bundle counts. These are the
  regressions that matter: a bolt pattern (`5x112`) or a rim size (`7x16`)
  misread as a pack size produces a confidently wrong per-unit price.

When a real fixture reveals a phrasing not covered here, add it here as well —
the real fixtures stay untouched.
