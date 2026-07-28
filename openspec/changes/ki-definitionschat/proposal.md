## Why

**You cannot add a product.** Nine changes in, the pipeline searches, matches, asks, records and alerts on a schedule — and the only way to put something into it is to edit `src/db/seed.ts` and wipe the database. Every screen reads products; nothing creates one.

That is also the missing half of what makes this tool different from Keepa. A tracked product is a *specification*, not a URL, and turning "winterreifen für meinen golf, nicht mehr als 480 für alle vier" into that specification is the thing an LLM is genuinely needed for. Without it the differentiator exists only in the data model.

Three things make this more than "add a chat screen":

1. **The tool schema has never been sent to the API.** `buildProductSpecToolSchema()` is derived from the Zod spec and covered by a unit test, but no request has ever carried it. A derived schema the API rejects — nesting, `additionalProperties`, an unsupported keyword — fails at the moment the user first tries to use the product.

2. **A specification the chat invents must survive the worker.** The model produces JSON that satisfies a JSON Schema; the worker reads it through `parseSpec`. Those are two different validators over the same shape. Anything that passes the first and fails the second is a product that is stored and then unreadable — visible on every screen, processed by nothing.

3. **The chat can create products that can never match.** This one is written down as a landmine already: an attribute key with no matcher in `src/lib/match/attributes.ts` escalates *every* offer to `uncertain`. There are four matchers — `size`, `season`, `condition`, `load_index`. A model free to invent `farbe` or `tragfähigkeit` produces a product whose every offer becomes a review question nobody can answer, forever. The review queue was just built; this is how it gets flooded.

There is a fourth, quieter one: `searchQueries` come from the model, and each query is a metered search. Three per product per run against roughly 100 a month. A model that helpfully emits eight queries triples the burn on a budget nobody is watching.

## What Changes

- An **`/produkte/neu` screen**: chat on the left, the specification filling in live on the right, per the UI spec's two-column layout.
- A **definition conversation** using the two tools that already exist — `ask_clarifying_question` for one question at a time, `save_product_spec` when everything is settled.
- **The result is validated before it is offered**, with the same `parseSpec` the worker uses. A specification that fails is a question back to the user, not a stored product.
- **Attribute keys are constrained to what the matcher table can check.** The model is told which keys exist, and a specification carrying an unknown one is rejected rather than saved — with the unmatched key named, so the gap is visible instead of silently producing an unmatchable product.
- **Search queries are bounded**, so one conversation cannot commit the month's quota.
- **Creating the product** is a mutation like the others: validated, transactional, returning a result rather than throwing.
- `ANTHROPIC_API_KEY` joins the other secrets — `.env` only, redacted from every error and log line.
- The "+ Neues Produkt" buttons, which currently lead nowhere, lead here.

Explicitly **not** in scope:

- **LLM verification of uncertain offers.** The designed flow is filter → model → user, and this change builds neither the middle step nor changes the review queue. It does make it affordable later: the client and key handling land here.
- **Editing an existing specification through the chat.** Threshold edits already work; full re-definition is a separate problem and a separate screen state.
- **Streaming responses.** A turn that appears all at once is fine for a handful of exchanges, and streaming adds a failure mode (a half-arrived tool call) that buys nothing here.

## Capabilities

### New Capabilities

- `product-definition`: turning a vague description into a validated product specification through conversation. Covers the two-tool exchange, what happens when the model produces something invalid, the constraint that attribute keys must be checkable, the search-query bound, secret handling, and what the screen may show before a specification is complete.

### Modified Capabilities

- `product-mutation`: creating a product. The capability currently covers changing and deleting one — status, threshold, alerting, removal — because until now nothing could create one outside the seed.

## Impact

**Dependencies** — `@anthropic-ai/sdk` (new). First runtime dependency that talks to a paid API from the *web app* rather than the worker.

**Code** — new `src/lib/llm/define.ts` (the conversation), `src/lib/view/definition.ts`, `app/produkte/neu/` with its Server Actions, a `createProduct` mutation in `src/db/mutations.ts`. `src/lib/match/attributes.ts` needs nothing new: it already exports `MATCHED_ATTRIBUTE_KEYS`, which is exactly the list the prompt and the validation have to agree with.

**Testing** — the client is injected, exactly like `search` in the pipeline and `fetch` in the notifier, so the suite never makes a live call. The no-network guard stays intact.

**Cost and secrets** — the model is stateless, so every turn resends the whole conversation including `tool_result` blocks; a long clarification loop is quadratic in tokens. `max_tokens` is required on every call. The key is a secret with the same handling as `SERPAPI_KEY` and the ntfy topic.

**Verification** — buildable and testable without a key. What a key alone can prove: that the derived schema is accepted, that the model actually calls the tools instead of answering in prose, and that a real conversation converges. Those go in `docs/findings/` as open, in the same form as the SerpApi and ntfy gaps — not quietly assumed.

**Model choice** — the implementation plan names `claude-opus-4-8`, which is from an earlier draft and no longer a current model. The design picks from the present lineup rather than copying that string.
