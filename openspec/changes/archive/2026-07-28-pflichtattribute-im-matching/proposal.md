## Why

A specification can state `requiredAttributes: { size: "205/55 R16", season: "winter" }`, and nothing reads it. Matching consults only `matchRules.mustInclude`. The audit recorded the consequence as a known limit in the offer corpus:

```
"4x Continental PremiumContact 6 205/55 R16 91V Sommerreifen"  →  accept
```

A summer tyre passes a winter specification. Right size, allowed brand, plausible price — and the one field that says "winter" is decorative.

This is worse than a missing feature. The user fills in a field the interface offers, the field is stored, it appears on the detail screen under "Spezifikation", and it changes nothing. Every surface says the constraint is active. Only the matching disagrees, silently, in a background run nobody watches.

It has to be settled now rather than later for a specific reason: the definition chat is what will *populate* these attributes. Building the chat against a field with undefined semantics means either encoding the interpretation twice, or discovering after the fact that the chat was filling in something inert.

## What Changes

- Add an attribute rule to the deterministic filter, evaluated alongside the other title-content rules.
- Interpret attributes through **per-key matchers** rather than as raw substrings, because an attribute value is not generally a substring of a title. `season: "winter"` must match `Winterreifen`, `M+S` and `Alpin`; `size: "205/55 R16"` must match both `205/55 R16` and `205/55R16`.
- Define what happens for an attribute key the system has no matcher for: the offer becomes `uncertain`, never silently accepted. An unknown constraint is doubt, and this project escalates doubt.
- Count required attributes as discriminating, so a specification with attributes but no `mustInclude` tokens stops being treated as too loose to decide.
- Report which attribute failed and what it was looking for, in the same structured form the other rules use.
- Correct the offer corpus entry that currently records the summer-tyre acceptance as expected behaviour.

Not in scope: optional attributes (they exist to influence ranking, which does not exist yet), deriving `mustInclude` tokens at specification-creation time, and the definition chat itself.

## Capabilities

### Modified Capabilities

- `offer-matching`: Gains a required-attribute rule and its unknown-key escalation. The discriminability requirement changes meaning — attributes now count — so it is modified rather than merely extended. Rule precedence is extended to place the new rule.
- `product-spec`: Required attributes stop being an undefined field. The specification gains the obligation that a stored attribute is honoured by matching or explicitly escalated, so a user filling in a field can rely on it doing something.

### New Capabilities

None. This change makes an existing field mean what it already appears to mean.

## Impact

- **New code**: an attribute-matcher table and the rule itself, in `src/lib/match/`. No new dependencies.
- **Existing code**: `src/lib/match/filter.ts` gains the rule, a reason variant, and a changed `isDiscriminating`. The offer corpus gains cases and loses its known-limit entry.
- **Behavioural change**: offers that previously passed will now be rejected or escalated. That is the point, but it means the filter's output on the same input changes — worth stating plainly, since a filter that quietly starts rejecting more is otherwise indistinguishable from a bug.
- **Escalation volume**: an unknown attribute key routes to `uncertain`, so a specification using an attribute nobody wrote a matcher for sends every offer to review. That is the intended failure mode — loud rather than silent — but it makes the matcher table's coverage a real operational concern, recorded rather than assumed.
- **Downstream**: the definition chat, when built, must produce attribute keys the matcher table knows, or accept that it is filling in fields that escalate. This change is what makes that a visible decision.
- **No API keys and no SerpApi quota required.**
