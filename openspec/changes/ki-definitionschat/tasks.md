> **Buildable and testable without a key**, like SerpApi and ntfy before it: the client is injected. Three things only a real `ANTHROPIC_API_KEY` can settle are marked **[BRAUCHT KEY]** — they are verification, not construction.
>
> **The constraint that matters most is group 3.** An attribute key with no matcher escalates *every* offer for that product to `uncertain`, forever, and no answer in the review queue helps. This change is what arms that landmine; group 3 is what disarms it.

## 1. Dependency and configuration

- [x] 1.1 Add `@anthropic-ai/sdk`; record the install in `docs/system-changes.md`
- [x] 1.2 Add `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` to `.env.example`, key marked as a secret alongside `SERPAPI_KEY` and `NTFY_TOPIC`
- [x] 1.3 Default the model to `claude-opus-5` — **not** the plan's `claude-opus-4-8`, which is a previous generation. Do not downgrade for cost; that is the user's call, made through `ANTHROPIC_MODEL`
- [x] 1.4 Confirm the SDK is only ever imported from server code; a key in a client bundle is a published key

## 2. The conversation

- [x] 2.1 Add `src/lib/llm/define.ts` taking an **injected** client, so tests issue no request
- [x] 2.2 Build the system prompt, naming the checkable attribute keys from `MATCHED_ATTRIBUTE_KEYS` rather than a hardcoded list
- [x] 2.3 Send both existing tools with `tool_choice: { type: "any" }`, so a turn is always a question or a specification and never prose
- [x] 2.4 Set `max_tokens` generously (16000): it caps thinking **plus** response, and thinking is on by default — a tight budget truncates the answer, not the reasoning
- [x] 2.10 Check `stop_reason === "refusal"` **before** reading `content` — a declined request returns 200 with empty content, which would otherwise look like „kein Werkzeug aufgerufen"
- [x] 2.5 Resend the full history including `tool_result` blocks; the model is stateless
- [x] 2.6 Return a discriminated result — question / specification / failure — so no caller can read one as another
- [x] 2.7 Stop at `MAX_TURNS = 12` and report non-convergence rather than saving what was collected
- [x] 2.8 Redact the key from every thrown value and log line
- [x] 2.9 Test each branch against a stubbed client, including a provider error and an unparseable tool payload

## 3. Guarding what the model produces

- [x] 3.1 Validate every produced specification with `parseSpec` — the validator the worker reads through, not a second one
- [x] 3.2 Reject a `requiredAttributes` key with no matcher, **naming the key**
- [x] 3.3 Allow optional attributes to carry any key; they do not gate a match
- [x] 3.4 Reject more than `MAX_SEARCH_QUERIES = 5`, and reject zero
- [x] 3.5 Never repair a rejected specification silently — a filled-in default is a product the user never agreed to
- [x] 3.6 Test: unknown required key rejected; known keys accepted; the seed's own specs still pass
- [x] 3.7 Test that a specification which validates but cannot match is impossible to store through this path

## 4. Creating the product

- [x] 4.1 Add `createProduct` to `src/db/mutations.ts`, returning a result rather than throwing
- [x] 4.2 Write `spec_json` and the lifted `threshold_amount` / `threshold_scope` in **one** transaction, as `updateThreshold` does
- [x] 4.3 New products start active with alerting enabled
- [x] 4.4 Support creation without a threshold: tracked, never alerts, both representations agreeing
- [x] 4.5 Test that a failure part-way writes nothing
- [x] 4.6 Test that the created product is readable by `loadProductSummaries` and by the worker's `selectActiveProducts`

## 5. The screen

- [x] 5.1 Add `app/produkte/neu/page.tsx` with `runtime = "nodejs"` and `dynamic = "force-dynamic"`
- [x] 5.2 Server Actions for the conversation; the SDK and the key stay server-side
- [x] 5.3 Two columns per the UI spec: chat left, specification filling in right
- [x] 5.4 Mark values not yet settled as still open, so "not asked yet" does not read as "empty"
- [x] 5.5 „Produkt anlegen" stays inactive until a complete specification has passed validation — absent or working, never editable-but-inert
- [x] 5.6 Show a rejection with its reason, including the offending attribute key
- [x] 5.7 Empty state with the UI spec's starting suggestions
- [x] 5.8 Without a configured key: say the definition chat is unavailable and why — do not render a chat that cannot answer
- [x] 5.9 Keep the transcript across a failed turn, so a provider error does not discard the conversation

## 6. Wiring it in

- [x] 6.1 Point the existing „+ Neues Produkt" buttons at `/produkte/neu`; they currently lead nowhere
- [x] 6.2 Check the empty states on Dashboard and Produkte, which tell the user to run `pnpm db:seed` — that is no longer the only way
- [x] 6.3 Update the sidebar if it implies products cannot be created

## 7. Close out

- [x] 7.1 Run `pnpm verify`
- [x] 7.2 Run `pnpm build` — the server/client boundary is not lint-enforced and surfaces here
- [x] 7.3 Confirm the suite still issues zero live requests
- [x] 7.4 Send one real request and confirm the **derived tool schema is accepted** — the single thing no test here can settle. → 31.12.2026, accepted by `claude-opus-5-5`.
- [x] 7.5 Confirm the model calls the tools rather than answering in prose. → A tool call in every one of six real answers.
- [x] 7.6 Run one real conversation to a created product, then let the worker pick it up. → Five turns, one product. The worker ran it against stored real answers, which costs no search.
- [x] 7.7 Record 7.4–7.6 in `docs/findings/` — as open if no key is available, in the same form as the SerpApi and ntfy gaps
- [x] 7.8 Update `CLAUDE.md`: products can be created, attribute keys are constrained to the matcher table, the model default and why
- [x] 7.9 Run `openspec validate ki-definitionschat --type change --strict`
