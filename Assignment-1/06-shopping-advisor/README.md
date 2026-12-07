# Shopping Advisor Agent (Assignment 06)

An Express service that answers shopper questions about a small, fictional electronics shop. One LangChain agent (`createAgent`, Gemini via `@langchain/google`) decides which tools to call: four deterministic catalogue tools written in JavaScript, and Tavily web search for market prices. The HTTP layer returns only the agent's final sentence(s).

## At a glance

| Item | Value |
| --- | --- |
| Endpoint | `POST /shopping/chat` |
| Default port | `3106` |
| Model | Gemini through `ChatGoogle` from `@langchain/google` (model name comes from `GEMINI_MODEL`) |
| Web research | `TavilySearch` from `@langchain/tavily`, max 5 results |
| Runtime | Node.js 20+, ES modules, npm |

## Quick start

```bash
npm install
cp .env.example .env      # then fill in the three values below
npm start                 # [startup] shopping advisor ready on http://localhost:3106 ...
```

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Google AI Studio key used by `ChatGoogle` |
| `GEMINI_MODEL` | Any Gemini model your key can call, e.g. `gemini-2.5-flash` |
| `TAVILY_API_KEY` | Tavily key for the market search tool |
| `PORT` | Optional, defaults to `3106` |

If a required variable is missing, the process stops at startup and names the missing keys.

## Calling the endpoint

Request body: `{"prompt": "<question>"}`. Success body: `{"response": "<final answer text>"}`.

```bash
# store price lookup
curl -s -X POST http://localhost:3106/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"How much does the MacBook Air cost in your shop?"}'

# budget + RAM + stock in one question
curl -s -X POST http://localhost:3106/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Which 16GB laptop can I take home today if my ceiling is INR 60,000?"}'

# store vs online comparison (store tool + Tavily)
curl -s -X POST http://localhost:3106/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"How does your ASUS Vivobook price stack up against online retailers?"}'

# bundle inside a budget (quote_bundle)
curl -s -X POST http://localhost:3106/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"I have INR 60,000 in total. Pick me a laptop plus a mouse and keyboard that fit."}'
```

### Status codes and error body

Every error uses one shape:

```json
{ "error": { "type": "invalid_request", "message": "The request body failed validation.", "issues": [{ "field": "prompt", "problem": "prompt cannot be empty or only whitespace" }] } }
```

| Status | `error.type` | When |
| --- | --- | --- |
| 200 | - | Agent produced a final text answer |
| 400 | `invalid_request` | Body is not an object, `prompt` missing, not a string, blank, or over 3000 characters (checked with Zod) |
| 400 | `malformed_json` | Body is not parseable JSON |
| 404 | `not_found` | Any other route |
| 413 | `payload_too_large` | Body over 16 KB |
| 502 | `advisor_unavailable` | Gemini or the agent run threw (rate limit, network, bad key) |
| 502 | `empty_answer` | The run ended without any text (for example, on a pending tool call) |
| 504 | `advisor_timeout` | The agent run exceeded 90 seconds |

Upstream error details go to stderr only; the client gets a generic message.

## Tool belt

| Tool | Kind | Input (Zod) | What it returns |
| --- | --- | --- | --- |
| `search_product` | Custom | `productName` string, 2-80 chars | `found` with store price, RAM and stock; `ambiguous` with candidate names; or `not_found` with the list of products the shop sells |
| `filter_products` | Custom | `category` string; optional `maxPrice` (non-negative number, inclusive); optional `minRamGB` (integer 1-256) | Matches split into `inStock` and `outOfStock` arrays, plus the normalised criteria |
| `check_stock` | Custom | `productName` string | `unitsInStock`, `availability` ("in stock" / "out of stock") and `canBuyNow` |
| `quote_bundle` (bonus) | Custom | `items[]` of `{ productName, quantity? }` (1-10 items, quantity 1-20); optional `budget` | Per-line `unitPriceINR x quantity`, `totalINR`, `fitsBudget`, `leftoverINR` or `overBudgetByINR`, and stock sufficiency per line |
| `tavily_search` | External | Tavily's own schema (`query`, optional filters) | Web results with titles, URLs and snippets |

Every custom tool response carries `"source": "store catalogue (fictional prices in INR)"` so store evidence can never be mistaken for a web result.

## Design notes

- **Catalogue logic is plain JavaScript.** `lib/inventory/queries.js` holds pure functions; the tools in `lib/agent/storeTools.js` are thin Zod-validated wrappers. All filtering, price comparisons and bundle totals happen there, never in the model.
- **Name matching.** Names are split into lowercase words. `mac-book AIR` matches `MacBook Air` because the joined words are equal; `vivobook` matches because every query word appears in the product name; `Apple MacBook Air 13 inch` matches because every product word appears in the query. Two or more hits give `ambiguous` instead of a guess.
- **RAM.** `"16GB"` is parsed into the number 16. Products without a RAM field (accessories) never satisfy a RAM minimum.
- **Categories.** A small alias table maps `laptops`, `notebook` and `accessory` onto the two real categories; anything else returns `unknown_category` with the valid list.
- **Out-of-stock handling.** `filter_products` keeps the Dell Inspiron in a separate `outOfStock` list, so the agent can mention it without offering it. The system prompt forbids presenting it as buyable.
- **Bundle bonus.** `quote_bundle` resolves every name first. If any name is unknown or ambiguous, it returns `unresolved` and no total. Repeated products are merged into one line, and quantity is checked against stock.
- **System prompt layout** (`lib/agent/instructions.js`). The prompt is built from five titled sections: evidence per claim type, tool picking, business rules, web comparison rules and answer style. Mixed answers use `Store:`, `Online:` and `Advice:` labels so the shopper can tell store facts from web findings and from the recommendation.
- **Web comparisons.** The catalogue has no exact model numbers, so the prompt requires the agent to call online comparisons approximate unless a listing clearly matches. External prices must cite the exact URL Tavily returned.
- **Final text extraction** (`lib/agent/finalReply.js`). Only the last message of the run is used. It must be an `AIMessage` with no pending tool calls. Its standard `contentBlocks` are filtered to `text` blocks, so reasoning blocks are dropped. Anything else is treated as "no answer" and returns a 502.

## Tool execution log

Tool logging is done once, in a LangChain agent middleware (`lib/agent/toolTrace.js`, `wrapToolCall`), so it covers the custom tools and Tavily alike without touching any tool body. Each call prints two lines to stdout, and each request ends with an `[advisor]` summary:

```text
[tool] running filter_products with {"category":"laptop","maxPrice":60000,"minRamGB":16}
[tool] filter_products finished in 1 ms and returned {"source":"store catalogue (fictional prices in INR)","status":"ok",...}
[tool] running tavily_search with {"query":"ASUS Vivobook 16GB price India"}
[tool] tavily_search finished in 1840 ms and got 5 web result(s): https://... | https://...
[advisor] answered in 6120 ms; tools used: filter_products, tavily_search
```

If a tool throws, the middleware logs `[tool] <name> crashed after N ms: <reason>`, and the model gets an error `ToolMessage` telling it the data is unavailable. Tavily's own `{ "error": ... }` replies are logged as `reported an error: ...`. A general question that needs no tools prints only the `[advisor] ... tools used: none` line.

## Tests

```bash
npm test        # node --test, fully offline
```

The tests never touch the network. They use LangChain's `fakeModel()` as a scripted model and a stub `tavily_search` tool in place of the real Tavily client.

| File | Covers |
| --- | --- |
| `tests/inventory.test.js` | RAM parsing, category aliases, name matching (case, punctuation, ambiguous, unknown), inclusive budget (60,000 kept, 54,999 cuts), RAM filter, accessories without RAM, stock, bundle maths (exact-budget fit, merged quantities, over-budget, unknown items) |
| `tests/store-tools.test.js` | Each custom tool through `tool.invoke`, valid and invalid arguments (negative/infinite budget, fractional RAM, empty bundle), Tavily tool name and description |
| `tests/tool-trace.test.js` | Middleware log lines, crash-to-ToolMessage conversion, web result and error summaries |
| `tests/advisor-flow.test.js` | Full agent loop: a store lookup and a web search in one turn, a general question with zero tool calls, system prompt and all five tools bound, final-text extraction |
| `tests/chat-endpoint.test.js` | 200 body shape, every 400 case, malformed JSON, 502 on upstream error and on empty answer, 504 on timeout, JSON 404 |
| `tests/settings.test.js` | Required variables, default port 3106, invalid `PORT` |

## Screenshots

Captured live on 2026-12-07 against Gemini (`gemini-3.5-flash-lite`) and Tavily, server on port 3106. Each card shows the curl request, the HTTP status, the JSON body and the `[tool]` lines the server printed for that request.

| File | Prompt | Tools the agent actually ran | Result |
| --- | --- | --- | --- |
| `01-store-price-macbook-air.png` | How much does the MacBook Air cost in your shop? | `search_product` | INR 90,000, in stock |
| `02-laptops-up-to-60k.png` | Show me every laptop you sell for 60,000 rupees or less. | `filter_products` | Lenovo IdeaPad and ASUS Vivobook in stock; Dell Inspiron (exactly INR 60,000) listed as out of stock |
| `03-dell-inspiron-stock.png` | Can I buy a Dell Inspiron from you today? | `search_product` (its result carries `unitsInStock: 0`) | Out of stock, cannot be bought today |
| `04-16gb-laptop-under-60k.png` | Which 16GB laptop can I take home today if my ceiling is INR 60,000? | `filter_products` (`minRamGB: 16`, `maxPrice: 60000`) | ASUS Vivobook; Dell mentioned as out of stock |
| `05-vivobook-vs-online.png` | How does your ASUS Vivobook price stack up against online retailers? | `search_product` + `tavily_search` | Store INR 55,000 vs online listings with the Flipkart and Cashkr URLs Tavily returned; comparison called approximate |
| `06-bundle-within-60k.png` | I have INR 60,000 in total. Pick me a laptop plus a mouse and keyboard that fit. | `filter_products` x2 + `quote_bundle` | Lenovo IdeaPad + Logitech Mouse + Mechanical Keyboard = INR 50,000, INR 10,000 left (from `quote_bundle`) |
| `07-general-question-no-tools.png` | Can you explain what an operating system does? | none | Direct answer, log shows `tools used: none` |
| `08-blank-prompt-400.png` | `{"prompt": "   "}` | none | HTTP 400 `invalid_request` |
| `00-terminal-tool-log.png` | Whole capture session | all of the above | Server stdout. Multi-line stack traces from failed upstream calls are trimmed to one line each |

The session log also shows several `agent run failed` lines. These were Gemini free-tier `429` (quota) and `503` (high demand) errors, plus one run that hit the 90-second timeout. The Gemini key was shared with other projects at the same time. Those requests returned 502/504 to the client as designed and were retried; only successful runs are pictured.

## Folder map

```text
index.js                      entry: env check, Gemini + Tavily clients, listen
lib/settings.js               env validation (required keys, PORT default 3106)
lib/inventory/products.js     frozen starter catalogue
lib/inventory/queries.js      pure catalogue functions (match, filter, stock, bundle quote)
lib/agent/storeTools.js       Zod-validated tool() wrappers for the four store tools
lib/agent/marketSearch.js     TavilySearch configured for market research
lib/agent/instructions.js     sectioned system prompt
lib/agent/toolTrace.js        wrapToolCall middleware that logs every tool execution
lib/agent/advisor.js          createAgent wiring
lib/agent/finalReply.js       final-text extraction and tool-usage summary
lib/http/chatRequest.js       Zod request schema
lib/http/problems.js          shared error body
lib/http/app.js               Express app and status-code mapping
tests/                        node:test suites (offline)
```
