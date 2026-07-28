## Context

The audit recorded this in the offer corpus as a known limit rather than a bug, because fixing it needed a decision the audit was not scoped to make:

```json
{
  "rawTitle": "4x Continental PremiumContact 6 205/55 R16 91V Sommerreifen",
  "expect": { "verdict": "accept" },
  "note": "KNOWN LIMIT: season lives in an optional attribute no rule reads"
}
```

The note is slightly wrong, which is itself telling: `season` is in `requiredAttributes`, not the optional map. It was recorded as optional because, behaviourally, that is what it is — nothing distinguishes the two maps today.

Three options were on the table. The user has ruled out declaring the field purely descriptive, so the choice is between deriving `mustInclude` tokens when a specification is created, and having the filter interpret attributes directly.

## Goals / Non-Goals

**Goals:**

- A required attribute changes the outcome, or the offer is escalated because it cannot.
- Attributes interpreted per key, not as raw substrings.
- An attribute nobody wrote a matcher for is loudly visible rather than quietly skipped.
- Attributes count toward discriminability, so a well-specified product stops being treated as too vague.
- Reasons stay structured and quotable, as the other rules already are.

**Non-Goals:**

- Optional attributes. They exist for ranking, which does not exist. This change states that explicitly rather than leaving both maps equally undefined.
- Deriving search queries from attributes. Separate concern, separate change.
- The definition chat. This change makes the field mean something so the chat has something to fill in.
- A general attribute-matching engine. Four keys appear in practice; a table of four is not a framework.

## Decisions

### The filter interprets attributes; tokens are not derived at creation time

*Why not derive `mustInclude` tokens when a specification is created:* nothing creates specifications yet except the seed script. A derivation rule would have no enforcing caller, so the field would stay inert in exactly the way this change exists to fix, while looking solved. It also duplicates state — the attribute and its derived token would then both need to stay in step, and an edit to one would silently diverge from the other.

The deeper objection is that derivation loses information. `season: "winter"` cannot become a single token: the title may say `Winterreifen`, `M+S` or `Alpin`. A token `"winter"` catches the first and misses the others, and no single string catches all three. Interpretation needs to stay where it can be a function.

*Cost:* the filter gains domain knowledge about attribute keys. That is a real trade — the module was pleasingly generic. But the alternative puts the same knowledge in a worse place.

### Attributes are matched by per-key matchers with three outcomes

```
  matcher(attributeValue, title) →  "satisfied"  │  "contradicted"  │  "unknown"
                                        │               │                │
                                        ▼               ▼                ▼
                                     continue        reject          continue,
                                                                   but remember
```

*Why three and not two:* the interesting case is a title that says nothing about the attribute. Most titles do not state the season explicitly, and rejecting on absence would discard almost everything. Absence of evidence is not contradiction — the same rule the condition check already follows.

`unknown` here means "this title does not tell me", which is different from "no matcher exists for this key". The first is normal and harmless; the second is the failure this change is about.

### An attribute key with no matcher escalates the offer

*Why:* it is the whole point. Skipping an unknown constraint is what makes the field decorative. Escalating is consistent with the project's standing invariant, and it makes the matcher table's coverage visible — a specification using an unmatched key sends every offer to review, which is annoying in exactly the way that gets it noticed and fixed.

*Which invariant this protects:* on doubt, ask — never decide silently. This is the second place that invariant has needed defending in the filter; the first was the too-loose specification.

*Cost and honest risk:* the escalation is loud. If the definition chat later invents attribute keys freely, the review queue fills with questions nobody can answer. That is a real operational hazard, recorded in Risks, and it is an argument for the chat constraining itself to known keys rather than for softening this rule.

*Alternative considered:* treat an unknown key as a case-insensitive substring check — a "best effort" fallback. Rejected: it would silently succeed for `season: "winter"` against `Winterreifen` and silently fail against `M+S`, producing a rule that works often enough to be trusted and wrongly often enough to matter. A fallback that is right most of the time is worse than one that admits it does not know.

### Rejection outranks escalation

Attribute contradictions are evaluated before the uncheckable-attribute escalation.

*Why:* an offer contradicting the size is wrong whether or not some other attribute is uncheckable. Reporting the uncheckable one would put a question in the review queue about the wrong thing — and the review queue's value is that its questions are answerable and specific.

This extends the precedence rule the capability already states, rather than inventing a new principle: cheap-and-decisive first, and a rule that can reject before a rule that can only defer.

### Attributes count as discriminating

`isDiscriminating` currently checks tokens and the brand requirement. It gains attributes.

*Why:* the current behaviour is a second symptom of the same bug. A specification stating size and season describes its product precisely — calling it "too loose to decide" and escalating everything was only correct while attributes did nothing.

### The matcher table starts at four keys and says so

`size`, `season`, `condition`, `load_index` — the keys that actually appear. Everything else escalates.

*Why not more:* speculative matchers for keys nobody uses are untested code that looks like coverage. The table is a lookup, and adding an entry is a small, obvious change with an obvious test.

## Risks / Trade-offs

**The change makes the filter stricter, and stricter looks like broken** → Offers that passed will now be rejected or escalated. On the seeded data the summer-tyre case flips from accept to reject, which is the intended outcome but is indistinguishable in a log from a regression. Mitigation: the corpus entry that recorded the old behaviour as expected is corrected in the same change, so the test suite states the new expectation explicitly rather than merely stopping to complain.

**Escalation volume from unknown keys** → A specification using one unmatched attribute sends every one of its offers to review, and the user cannot resolve it from the review queue — the fix is a code change. Mitigation: the reason names the attribute, so the message says what is missing rather than posing an unanswerable question. Recorded as an operational concern; the honest answer is that the matcher table has to keep up with what the chat produces.

**Season matching is a synonym list, and synonym lists are never finished** → `Winterreifen`, `M+S`, `Alpin`, `WinterContact`, `Blizzak`, `UltraGrip` — brand-specific winter lines are effectively unbounded. Mitigation: the matcher returns `unknown` for a title it cannot classify, so an unrecognised winter line is not rejected, only unconfirmed. The failure mode is a missed rejection, not a wrong one, which is the right direction for a rule whose vocabulary is incomplete.

**Size normalisation is another near-miss trap** → Stripping spaces to compare `205/55 R16` with `205/55R16` also brings `205/55 R160` closer. Mitigation: compare on a normalised form with an explicit boundary check, and put the adjacent-size cases in the corpus, where they already caught a sloppier rule once.

**Domain knowledge lands in the filter** → The module stops being purely structural. Accepted deliberately, with the reasoning recorded above; the alternative placements are worse, not better.

**No live data still** → Every synonym and format variant here is invented, like the rest of the corpus. Mitigation: the standing note in `docs/findings/serpapi-response.md` gains this rule to the list of things the first real capture should be replayed against.

## Migration Plan

No schema change, no data migration, no new dependency. Stored specifications are unaffected — the same `requiredAttributes` they already carry simply start being read.

Behaviour changes, which is the point. Rollback is reverting the change; no stored state would need repair.

The seeded winter-tyre specification already carries `season: "winter"`, so the effect is visible immediately after `pnpm db:seed` without any fixture edit.

## Open Questions

- **Should `condition` move out of the attribute map?** It is both a top-level spec field and a plausible attribute key, and the filter already has a condition rule. Two paths to the same constraint is exactly the kind of duplication this project has been burned by. Leaning toward the matcher deferring to the existing rule and the key being rejected at validation, but that is a spec change worth its own decision.
- **What should the review queue offer for an uncheckable attribute?** The user cannot resolve it — the fix is code. Perhaps such items belong in a different list, or should be aggregated into one notice per specification rather than one per offer. Belongs with the review-queue change.
- **Should the definition chat be constrained to known attribute keys?** Constraining it keeps the review queue clean and makes the tool schema more prescriptive. Not constraining it lets a user express something real that the system then admits it cannot check. The second is more honest and noisier; decide when building the chat.
