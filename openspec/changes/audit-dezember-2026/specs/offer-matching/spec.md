## MODIFIED Requirements

### Requirement: Three-verdict classification

The system SHALL classify every offer against a specification as exactly one of three verdicts: `accept`, `reject`, or `uncertain`.

Classification MUST be deterministic — the same offer and specification always produce the same verdict — and MUST involve no model call. `uncertain` is a first-class outcome meaning "only the user can decide this", not a synonym for rejection.

An uncertain offer MUST NOT be decided by a model either. It is uncertain because its title leaves out what would decide, or because the specification asks for nothing that tells products apart. A model reads the same title and could only guess.

#### Scenario: Clear match accepted

- **WHEN** an offer titled `4x Continental TS860 205/55 R16 91H` at 498 € is classified against a winter-tyre specification requiring `205/55` and `R16` with Continental in its brand allowlist
- **THEN** the verdict is `accept`

#### Scenario: Clear mismatch rejected

- **WHEN** an offer titled `Continental TS860 195/65 R15 91H` is classified against a specification requiring `205/55` and `R16`
- **THEN** the verdict is `reject`

#### Scenario: Classification is repeatable

- **WHEN** the same offer is classified against the same specification twice
- **THEN** both runs produce the same verdict and the same reason

#### Scenario: No model is consulted

- **WHEN** any offer is classified
- **THEN** no network request and no model call occurs

#### Scenario: Doubt goes to the user

- **WHEN** an offer is classified as `uncertain`
- **THEN** it becomes a question in the review queue without a model having seen it

### Requirement: Required title tokens

The system SHALL reject an offer whose title does not contain every token the specification's match rules require.

Title and token MUST be compared piece by piece, as words and numbers, and not as bare characters. Titles are typed by hand and by machines, and one thing is written many ways: case, spaces, hyphens, written-out umlauts and the decimal sign MUST NOT decide. A comparison of bare characters misses those, and finds what is not there.

A token MUST begin and end where a word or a number of the title does. A word of at least four letters MAY also be part of a German compound; a shorter one is as often a fragment as a part. Merchants join two fields without a space (`ContinentalWinter Contact`), so a capital after a small letter MUST count as the beginning of a word.

#### Scenario: Missing required token

- **WHEN** a specification requires the tokens `205/55` and `R16` and an offer title contains only `205/55`
- **THEN** the verdict is `reject`
- **AND** the reason identifies the missing token

#### Scenario: Tokens present in any order

- **WHEN** a specification requires `205/55` and `R16` and an offer title contains both in the reverse order
- **THEN** the token rule does not reject the offer

#### Scenario: Case-insensitive matching

- **WHEN** a specification requires `R16` and an offer title contains `r16`
- **THEN** the token rule does not reject the offer

#### Scenario: The same thing written differently

- **WHEN** a specification requires `WH-1000XM5` and an offer title reads `Sony WH1000 XM5 schwarz`
- **THEN** the token rule does not reject the offer

#### Scenario: A number inside a longer one

- **WHEN** a specification requires `8 GB` and an offer title says only `128GB`
- **THEN** the verdict is `reject`

#### Scenario: Two words written together

- **WHEN** a specification demands the brand `Continental` and an offer title begins with `ContinentalWinter Contact`
- **THEN** the brand is found

#### Scenario: Part of a compound

- **WHEN** a specification requires `Kaffee` and an offer title says `Kaffeepads`
- **THEN** the token rule does not reject the offer

### Requirement: Brand allowlist

The system SHALL reject an offer whose title names none of the specification's allowed brands, when the specification demands a brand match.

A brand is a name and MUST be found as a whole one, in whatever spelling the title uses. Part of another word is not the brand: `LG` is in `Felge` and `Dell` in `Modell`.

When the specification does not demand a brand match, or its allowlist is empty, the brand rule MUST NOT reject anything — an empty allowlist means every brand is acceptable, not that none is.

#### Scenario: Brand outside the allowlist

- **WHEN** a specification demands a brand match with Continental, Michelin and Goodyear allowed, and an offer titled `4x Nexen Winguard 205/55 R16` is classified
- **THEN** the verdict is `reject`
- **AND** the reason identifies the brand rule

#### Scenario: Brand inside the allowlist

- **WHEN** the same specification classifies an offer titled `4x Michelin Alpin 6 205/55 R16`
- **THEN** the brand rule does not reject the offer

#### Scenario: Brand as part of another word

- **WHEN** a specification demands the brand `LG` and an offer title says `Felge` and names no brand
- **THEN** the verdict is `reject` by the brand rule

#### Scenario: Brand match not demanded

- **WHEN** a specification carries a brand allowlist but does not demand a brand match
- **THEN** the brand rule rejects nothing

#### Scenario: Empty allowlist accepts any brand

- **WHEN** a specification demands a brand match but its allowlist is empty
- **THEN** the brand rule rejects nothing

### Requirement: Condition constraint

The system SHALL reject an offer that is evidently used when the specification requires new items, and evidently new when the specification requires used items.

Everything not sold as new counts as used: returned, displayed, refurbished, retreaded and B-grade goods, and what is offered „wie neu“. They are the cheap offers, so the one that passes as new is the one that gets announced.

The provider's own mark for second-hand goods MUST outrank the title, which rarely mentions the condition. A missing mark proves nothing.

A tyre whose title states its tread depth counts as used: nobody measures a new one, and it is often the only hint. The depth counts only beside a tyre size with its load index, because the size alone also stands on snow chains, whose links are measured in millimetres too.

Because condition is rarely stated explicitly, an offer giving no indication MUST NOT be rejected on condition alone — absence of evidence is not evidence of mismatch. A specification accepting any condition MUST NOT reject on this rule at all.

#### Scenario: Used offer against a new-only specification

- **WHEN** a specification requires new items and an offer title marks it as used
- **THEN** the verdict is `reject`
- **AND** the reason identifies the condition rule

#### Scenario: Marked as used by the provider only

- **WHEN** a specification requires new items, the provider marks the listing as refurbished and its title says nothing about it
- **THEN** the verdict is `reject` by the condition rule

#### Scenario: „Wie neu“ is not new

- **WHEN** a specification requires new items and an offer title says „wie neu“
- **THEN** the verdict is `reject` by the condition rule

#### Scenario: Tread depth stated

- **WHEN** a specification requires new items and an offer is titled `Continental TS 850 205/55 R16 91H 6-6,5mm`
- **THEN** the verdict is `reject` by the condition rule

#### Scenario: Snow chains

- **WHEN** a title names the size `205/55 R16` and `9 mm` but no load index
- **THEN** the condition rule takes no tread depth from it

#### Scenario: Condition unstated

- **WHEN** a specification requires new items and an offer title says nothing about condition
- **THEN** the condition rule does not reject the offer

#### Scenario: Any condition accepted

- **WHEN** a specification accepts any condition
- **THEN** the condition rule rejects nothing

### Requirement: Rule precedence is defined

The system SHALL apply rules in a fixed order and MUST report the first failure rather than an arbitrary one, so that the explanation is stable across runs and versions.

Rules that do not depend on price MUST be evaluated before rules that do, so an offer that is wrong on its face is rejected without reference to a price that may not even be interpretable.

A rule that can reject MUST be evaluated before a rule that can only escalate. An offer contradicting a checkable attribute is wrong whether or not some other attribute is uncheckable, and reporting the uncheckable one would send the user a question about the wrong thing. This includes the price rule wherever the price can be interpreted: a valve cap for 3 € is no question either.

#### Scenario: Offer failing two rules

- **WHEN** an offer fails both the token rule and the brand rule
- **THEN** the reported reason is the same on every run

#### Scenario: Wrong product with an unresolved price

- **WHEN** an offer fails the token rule and also has an unresolved price unit
- **THEN** the verdict is `reject`, not `uncertain`

#### Scenario: Contradiction outranks an uncheckable attribute

- **WHEN** an offer contradicts one required attribute and the specification also requires a second attribute that has no matcher
- **THEN** the verdict is `reject` naming the contradicted attribute, not `uncertain`

#### Scenario: Implausible price outranks an uncheckable attribute

- **WHEN** an offer's comparison value is implausibly low and the specification requires an attribute that has no matcher
- **THEN** the verdict is `reject` by the price rule, not `uncertain`

### Requirement: An attribute with no matcher escalates

The system SHALL classify an offer as `uncertain` when the specification requires an attribute for which no matcher exists, rather than ignoring that attribute.

Silently skipping an unknown constraint is what this change exists to remove: it makes a stored requirement decorative while every surface presents it as active. An unknown attribute is doubt, and doubt is escalated.

An attribute without a matcher MUST count as settled once its value is one of the specification's required tokens: the title is then searched for exactly that. This is how an answer in the review queue ends the question it was given to. Without it, a learned token changes nothing and the same question returns with every new offer.

#### Scenario: Unknown attribute key

- **WHEN** a specification requires an attribute whose key has no matcher and an offer passes every other rule
- **THEN** the verdict is `uncertain`
- **AND** the reason names the attribute that could not be checked

#### Scenario: Unknown attribute whose value is a required token

- **WHEN** a specification requires the attribute `run_flat` with the value `Runflat`, also requires the token `Runflat`, and an offer title contains it
- **THEN** the attribute raises no question

#### Scenario: Unknown attribute does not mask a rejection

- **WHEN** an offer fails a rule that does not depend on the unknown attribute
- **THEN** the verdict is `reject`, because the offer is wrong regardless of the attribute nobody can check

#### Scenario: Escalation is explainable

- **WHEN** an offer is escalated for an uncheckable attribute
- **THEN** the reported reason is suitable for quoting in a review question without further interpretation

## ADDED Requirements

### Requirement: A size the title leaves out is a doubt

The system SHALL classify an offer as `uncertain` when the specification requires a tyre size or a load index and the title names none.

A fitting offer states its size. A listing without one usually stands for all of them, at the price of the cheapest, so accepting it records the price of a different tyre — and that price is the lowest of the run, the one that gets announced.

Season and condition MUST NOT be treated this way. A season is often left to the model name, and a condition is stated only when it is not new; asking about each such title would fill the queue with offers that fit.

#### Scenario: Title without a size

- **WHEN** a specification requires the size `205/55 R16` and an offer is titled `Continental WinterContact TS 870 Winterreifen`
- **THEN** the verdict is `uncertain`
- **AND** the reason names the size and the value that is looked for

#### Scenario: Title without a season

- **WHEN** a specification requires the winter season and an offer title names a fitting size, but no season
- **THEN** the missing season raises no question

### Requirement: An amount that is no purchase price in the product's currency is rejected

The system SHALL reject an offer whose price is one month's payment, and an offer priced in a currency other than the one the product is tracked in. This applies whether or not the offer's unit could be resolved.

It is a rejection rather than a question, because no answer turns a monthly rate into the price or francs into euros. Recorded as they stand, both read as bargains: 15,99 a month beside 480 €.

An offer whose listing does not make the currency clear MUST be read as priced in the product's own.

#### Scenario: Monthly rate

- **WHEN** an otherwise matching offer is marked as a monthly rate
- **THEN** the verdict is `reject`
- **AND** the reason says that the amount is a monthly rate

#### Scenario: Another currency

- **WHEN** a product is tracked in EUR and an otherwise matching offer is priced in CHF
- **THEN** the verdict is `reject`
- **AND** the reason names the currency that is required

#### Scenario: Currency not stated

- **WHEN** an otherwise matching offer carries no currency
- **THEN** the currency rule does not reject it

### Requirement: Season lines are recognised with the brand in their name

The system SHALL recognise a tyre line as evidence of its season when the brand is written into the line's name, and MUST read a line sold for all seasons as such even where the title also carries the winter mark.

#### Scenario: Summer line with the brand in its name

- **WHEN** a specification requires the winter season and an offer title says `ContiEcoContact`
- **THEN** the verdict is `reject` naming the season

#### Scenario: All-season line with a winter mark

- **WHEN** a specification requires the winter season and an offer title says `AllSeasonContact M+S`
- **THEN** the verdict is `reject` naming the season
