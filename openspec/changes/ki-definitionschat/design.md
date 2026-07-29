## Context

Everything downstream of a product exists. Nothing creates one.

What is already in place is more than it looks:

- **`src/lib/llm/toolSchema.ts`** derives `save_product_spec`'s `input_schema` from `productSpecSchema` and hand-writes `ask_clarifying_question`. Both are unit-tested. Neither has ever been sent to the API.
- **`parseSpec` / `validateSpec`** are the validator the worker reads through, and the one thing a produced specification has to survive.
- **`MATCHED_ATTRIBUTE_KEYS`** is already exported from `src/lib/match/attributes.ts` — `size`, `season`, `condition`, `load_index`. This is the list the prompt and the validation must both agree with.
- **`updateThreshold`** establishes how the threshold is written twice, in one transaction, so `spec_json` and the lifted columns cannot disagree.
- The injected-dependency pattern from `search` (pipeline) and `fetch` (notifier), which is why the suite has never made a live call.

Three constraints shape the design. The Anthropic model is **stateless**, so every turn resends the whole conversation including `tool_result` blocks — cost grows with the square of the exchange. `max_tokens` is **required** on every call. And there is **no `ANTHROPIC_API_KEY`**, so everything here is built and tested against an injected client and verified later, exactly as SerpApi and ntfy were.

## Goals / Non-Goals

**Goals:**

- A product can be created from a description, without editing source.
- Nothing reaches the database that `parseSpec` would refuse.
- No product can be created whose attributes the matcher cannot check.
- One conversation cannot quietly commit the month's search quota.
- The user sees the specification before accepting it.
- The key never leaves the server, and never appears in output.

**Non-Goals:**

- **LLM verification of uncertain offers.** Filter → model → user is the designed flow; this builds neither the middle step nor touches the review queue. It does make that step cheap to add later, because the client and key handling land here.
- **Re-defining an existing product through the chat.** Threshold edits already work. Full re-definition needs an answer to "what happens to the price history when the definition changes", and that question deserves its own change.
- **Streaming.** A turn arriving all at once is fine for a handful of exchanges. Streaming adds a partially-arrived tool call as a failure mode and buys nothing at this length.
- **Persisting drafts.** An abandoned conversation is lost. See the decision below.

## Decisions

### `claude-opus-5`, configurable

Default `claude-opus-5`, overridable with `ANTHROPIC_MODEL`.

The implementation plan names `claude-opus-4-8` — a string that was never checked against a real lineup and is now a previous-generation model.

*Alternative rejected:* a cheaper model for cost. This was the first draft's choice, argued from the stateless resend making every turn pay for the whole history — and it is the wrong call to make on the user's behalf. Downgrading for cost is their decision, not the implementer's, and the artefact being produced here is not a chat reply: a specification is written once and then runs unattended for months, so a subtly wrong attribute or an over-broad search query costs more than the tokens ever will. Configurable precisely so that trade can be made deliberately.

*Alternative also rejected:* Haiku. The behaviour that matters most is tool discipline — always calling a tool, never answering in prose, never inventing schema keys — and that is where the smallest model is least reliable.

**`max_tokens` is 16000, not a tight budget.** Thinking is on by default on this model and `max_tokens` caps thinking *plus* the response together, so a budget sized around the expected answer truncates the answer rather than the reasoning.

### The model is forced to use a tool

Every request sets `tool_choice: { type: "any" }`.

*Alternative rejected:* letting the model reply in prose and parsing what comes back. That reintroduces exactly what the two-tool design exists to avoid — the difference between "asking something" and "done" becomes a guess about text. With `any`, a turn is always one of two well-formed shapes, and anything else is a provider error rather than an ambiguous answer.

*Protects:* "On doubt, ask — never decide silently", at the definition end. A prose reply that looked like a specification would be the silent decision.

### Attribute keys are validated in the definition layer, not in the Zod schema

The system prompt is generated from `MATCHED_ATTRIBUTE_KEYS`, and a produced specification carrying a `requiredAttributes` key outside that set is rejected with the key named.

*Alternative rejected:* tightening `productSpecSchema` so the constraint is expressed once and flows into the derived tool schema automatically. It is the more elegant version and it was not chosen: it makes the core specification type depend on the matching implementation, and `spec.ts` is currently free of that. The constraint only has one producer — this chat — and the seed. The review-queue amendment path cannot violate it, because `amendMatchRules` touches `mustInclude` and nothing else.

*Revisit if* a second producer of `requiredAttributes` ever appears. Then the rule belongs in the schema.

*Protects:* the review queue. An unmatchable required attribute escalates every offer forever, and no answer to any of those questions helps.

### The prompt says it, the server enforces it

Both, not either.

*Alternative rejected:* trusting the prompt. A system prompt is advisory; a model under pressure to be helpful will invent `farbe`. *Alternative also rejected:* enforcing only server-side and letting the model discover the rule by rejection — that burns a round trip and a turn of context to learn something it could have been told.

### Conversation state lives in the client, the key never does

The transcript is held by the client component and sent with each Server Action call. The SDK is constructed server-side per request; no key or SDK reaches the browser bundle.

*Alternative rejected:* a `drafts` table. It buys surviving a closed tab, and costs a schema change, a lifecycle question nobody wants to answer (when is an abandoned draft deleted?), and a second place a half-finished specification exists. A definition conversation is two minutes long.

The client can therefore send a forged transcript. That is acceptable and worth stating: this is a single-user local tool, and the *outcome* is validated server-side regardless of how the conversation claims to have gone.

### Bounds: five queries, twelve turns

`MAX_SEARCH_QUERIES = 5` and `MAX_TURNS = 12`, both rejections rather than truncations.

Five is not a budget policy — one product with five daily queries is 150 searches a month against an allowance of about 100. It is a safety net against a model that pattern-matches "be thorough", in the same spirit as `MAX_SEARCHES_PER_RUN`. The real frequency lever stays `WORKER_SCHEDULE`.

Twelve turns bounds the quadratic cost and catches a model that has started asking in circles. Hitting it is reported as what it is — the conversation failed to converge — rather than silently saving whatever was collected.

*Alternative rejected:* truncating the query list to the first five. Silently discarding part of what the model produced leaves a specification the user never saw agreed to.

### Creation writes the lifted columns in the same transaction

`createProduct` mirrors `updateThreshold`: `spec_json`, `threshold_amount` and `threshold_scope` in one transaction.

*Alternative rejected:* writing the specification and letting the first edit fix the columns. A product whose target the interface shows and the worker cannot see would never have worked — there is no "it used to be fine" moment to notice it.

## Risks / Trade-offs

**The derived tool schema may be rejected by the API** → this is the one thing no test here can settle. `zodToJsonSchema` output can carry keywords the tool API does not accept, and `productSpecSchema` has nested objects and records. Mitigation: the failure is loud (the request errors, the screen says the definition chat is unavailable), and it is recorded as open in `docs/findings/` rather than assumed working — the same treatment as the SerpApi field names.

**A validated specification can still be a bad specification** → the schema cannot tell "Winterreifen 205/55 R16" from "Winterreifen", and the second one matches half the internet. The `not-discriminating` classification already catches this downstream and routes it to the review queue as a product-level question. Accepted: the chat should discourage it, the filter is what enforces it.

**Cost grows with the square of the conversation** → stateless model, full history each turn, tool results included. Twelve turns bounds it. No caching of the system prompt is attempted; at this length it would be optimising the wrong thing.

**A key exists but has no credit, or is rate-limited** → indistinguishable from a broken key at the screen level. Both surface as "the definition chat is unavailable" plus the provider's message. Not worth distinguishing until it happens.

**A request can be declined outright** → the model's safety classifiers return a normal HTTP 200 with `stop_reason: "refusal"` and an empty or partial content array. Code that reads `content[0]` first would report "the model called no tool" and hide the cause, so the refusal is checked *before* the content is touched. Not adopted: the server-side `fallbacks` parameter, which would re-run a declined request on another model. It is beta, it cannot be verified here without a key, and it would add a second unproven mechanism to a change whose central open question is already whether the derived schema is accepted at all. For a chat that defines shopping specifications, a refusal means "rephrase the description", not a lost transaction. Worth revisiting once a real key exists.

**The seed remains a second way to create products** → and a divergent one: `db:seed` writes specifications directly, bypassing the attribute-key constraint. That is correct for fixtures — the seed deliberately contains an under-specified product to exercise the review queue — but it means the seed is not a check on this path and should not be read as one.

## Migration Plan

No schema change. `products` already holds everything a created product needs.

1. Add `@anthropic-ai/sdk`; record it in `docs/system-changes.md` like every other install.
2. Add `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` to `.env.example`, with the key marked as a secret alongside the others.
3. The screen and the conversation land together; neither is useful alone.

Rollback is removing the route — nothing else depends on it, and products created through it are ordinary products.

## Open Questions

- **Should the user be able to correct the specification directly before creating it?** The panel shows it filling in; editing a field by hand would be faster than another chat turn for a typo, and it would also be a second producer of `requiredAttributes` — which is exactly the case the attribute-key decision above says would move the constraint into the schema. Deliberately left out of this change; the answer decides whether that constraint moves.
- **What should happen to a conversation whose model call fails halfway?** The transcript survives in the client, so retrying is possible. Whether the retry resends the same turn or starts a fresh request is an implementation detail that the first real key will make obvious.
