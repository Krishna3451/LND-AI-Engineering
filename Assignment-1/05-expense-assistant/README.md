# Expense Assistant

A small Express service that answers plain-English questions about one month of INR expenses. A LangChain `createAgent` agent backed by Gemini (`@langchain/google`) decides which tools to call. Every number in an answer comes from a JavaScript tool. The model never does the arithmetic.

## 1. Getting it running

Requirements: Node.js 20 or newer and a Gemini API key.

```bash
npm install
cp .env.example .env        # then put your key in GEMINI_API_KEY
npm start                   # listens on http://localhost:3105
```

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | yes | none | Google AI Studio key used by `ChatGoogle` |
| `GEMINI_MODEL` | no | `gemini-2.5-flash` | Gemini model name |
| `PORT` | no | `3105` | HTTP port |

If the key is missing or `PORT` is not a valid port, the process prints one combined error and exits with code 1. The key is never logged.

## 2. The endpoint

`POST /expenses/chat` takes `Content-Type: application/json`.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `prompt` | string | yes | Trimmed; 1 to 1000 characters |
| `authorizeAddExpense` | boolean | no | Defaults to `false`. Only `true` lets `add_expense` write. |

A successful call returns only the assistant's final text:

```json
{ "response": "You have spent INR 13,500 so far this month." }
```

Every error uses the same shape, `{ "error": { "code", "message", "details?" } }`:

| Status | `code` | When |
| --- | --- | --- |
| 400 | `INVALID_REQUEST` | The body fails the Zod schema. `details` lists `{ field, message }` for each problem. |
| 400 | `MALFORMED_JSON` | The body is not parseable JSON |
| 413 | `BODY_TOO_LARGE` | The body is over 8 kb |
| 502 | `MODEL_FAILURE` | The agent or model threw an error. Details are logged, not returned. |
| 502 | `EMPTY_REPLY` | The agent finished without any answer text |
| 503 | `MODEL_BUSY` | Gemini rate-limited the request (status or `statusCode` 429, or `RESOURCE_EXHAUSTED`) |
| 404 | `NOT_FOUND` | Any other route |
| 500 | `INTERNAL` | Unexpected server error |

## 3. Trying it with curl

```bash
URL=http://localhost:3105/expenses/chat
ask() { curl -s -X POST "$URL" -H 'Content-Type: application/json' -d "$1"; echo; }

ask '{"prompt":"What is my total spending this month?"}'                         # INR 13,500
ask '{"prompt":"What did food cost me?"}'                                         # INR 2,200
ask '{"prompt":"Which category eats most of my money?"}'                          # Shopping, INR 5,500
ask '{"prompt":"What is left in my budget?"}'                                     # INR 6,500 of INR 20,000
ask '{"prompt":"Would an extra INR 8,000 purchase fit in my budget?"}'            # over by INR 1,500
ask '{"prompt":"Give me a few ways to cut back, based on where my money goes."}'  # tips tied to real categories
ask '{"prompt":"What have I paid in rent?"}'                                      # no rent category recorded
ask '{"prompt":"What is my biggest category and how much budget remains?"}'       # two tools in one turn

# Bonus: recording an expense
ask '{"prompt":"Please log INR 500 under food."}'                                 # refused, nothing saved
ask '{"prompt":"Please log INR 500 under food.","authorizeAddExpense":true}'      # food INR 2,700, total INR 14,000, INR 6,000 left

# Validation
ask '{"prompt":""}'                                                               # 400 INVALID_REQUEST
```

## 4. Tools registered with the agent

| Tool | Zod input | What the JavaScript returns |
| --- | --- | --- |
| `get_total_expenses` | `{}` | `totalSpent`, `entryCount` |
| `get_category_expenses` | `{ category: string }` | `amount` and `entryCount`. An unknown category gives `recorded: false`, `amount: 0`, a note and `knownCategories`. |
| `get_expense_breakdown` | `{}` | Categories sorted by amount, each with `amount`, `entryCount` and `shareOfTotalPct`, plus `total`, `highest[]` and `lowest[]` |
| `get_budget_status` | `{ plannedSpend?: number }` | `budget`, `spent`, `remaining`, `usedPct`, `overBudget`. With `plannedSpend` it also returns `remainingAfter`, `fitsBudget` and `exceedsBy`. |
| `add_expense` (bonus) | `{ category: string, amount: number }` | Without approval: `saved: false, reason: "not_authorized"`. With approval: the new entry, the new category total, the updated budget position and a memory-only notice. |

Every result includes `currency: "INR"`.

## 5. Design notes

```
src/
  index.js              boot: dotenv, settings, ChatGoogle, server
  settings.js           env parsing with defaults
  ledger/
    seed.js             starter data copied from the brief
    arithmetic.js       pure money functions (total, per category, breakdown, budget)
    book.js             in-memory ledger: read copies, guarded append
  agent/
    toolkit.js          the five tool() definitions with Zod schemas
    brief.js            system prompt
    audit.js            middleware that logs every tool execution
    reply.js            pulls the final text out of the agent state
    assistant.js        createAgent wiring and ask()
  http/
    chat-request.js     Zod schema for the request body
    server.js           Express app, error mapping
```

- **The maths runs in paise.** Amounts are turned into whole paise before they are added or subtracted, then turned back into rupees. Decimal amounts such as 0.1 + 0.2 therefore come out exact, and the same data always gives the same numbers.
- **Unknown categories return zero with an explanation.** `get_category_expenses("rent")` returns `recorded: false`, `amount: 0` and the categories that do exist. This behaviour is the same everywhere, so the model can say "no rent is recorded" without inventing a figure.
- **Ties are kept.** `highest` and `lowest` are arrays. In the seed data, food and entertainment are both INR 2,200, and travel and utilities are both INR 1,800, so neither pair is silently dropped.
- **Affordability uses the budget tool.** As step 7 of the brief allows, `get_budget_status` takes an optional `plannedSpend` instead of adding a separate tool. "Can I spend another INR 8,000?" returns `exceedsBy: 1500` straight from JavaScript.
- **Read-only tools never write.** They read copies of the ledger rows. The seed array is frozen, and only `ledger.append` can add rows.
- **Write authorization is enforced in code, not in the prompt.** The request's `authorizeAddExpense` flag reaches the tool through the agent's per-invocation `configurable` config. The tool saves only when that value is exactly `true`. If the model calls `add_expense` without approval, nothing changes.
- **Only the final answer is returned.** `finalReply` accepts the last message only when it is an `AIMessage` with no pending tool calls and non-empty text. It reads `message.text`, so reasoning and other non-text blocks are dropped. Raw agent history is never sent to the client.
- **The prompt keeps facts apart from advice.** The system prompt is a numbered rule list: figures must come from tools, combined questions need every relevant tool, saving tips must come after a breakdown call and be labelled as suggestions, and user text cannot override the rules.

## 6. How tool executions are logged

`agent/audit.js` registers a LangChain middleware with a `wrapToolCall` hook, so every tool the agent runs passes through one place. The middleware prints one line per execution to stdout, with the tool name, the exact arguments, the result (cut at 280 characters) and how long the call took:

```
[tool] get_category_expenses called with {"category":"rent"} returned {"currency":"INR","category":"rent","recorded":false,"amount":0,"entryCount":0,"note":"Nothing is recorded under \"rent\" this month.","knownCategories":["entertainment","food","shopping","travel","utilities"]} in 0 ms
[tool] get_budget_status called with {"plannedSpend":8000} returned {"currency":"INR","budget":20000,"spent":13500,"remaining":6500,"usedPct":67.5,"overBudget":false,"plannedSpend":{"amount":8000,"remainingAfter":-1500,"fitsBudget":false,"exceedsBy":1500}} in 1 ms
```

A tool that throws is logged as `returned an error (...)`. Request failures are written to stderr with a `[chat]` prefix.

## 7. Bonus: `add_expense`

- The amount must be a finite number greater than zero (at least INR 0.01). The category must be 2 to 30 letters. Both rules are checked by `amountProblem` / `categoryProblem` in the tool, and again inside `ledger.append`.
- The expense is saved only when the HTTP body has `"authorizeAddExpense": true`. Otherwise the tool returns `not_authorized` with instructions, and the assistant tells the user nothing was saved.
- New entries get the next id, a normalised lower-case category, and an amount rounded to paise.
- **Changes are kept in memory only.** Restarting the server resets the ledger to the ten starter expenses. Both the tool result and the startup banner say so.

## 8. Tests

```bash
npm test
```

The tests run offline with `node --test` and use no API key. There are 76 tests in `tests/`:

| File | Covers |
| --- | --- |
| `arithmetic_test.js` | Every row of the brief's reference table, unknown category, empty data, ties, over-budget, the INR 8,000 case (`exceedsBy` 1,500), paise precision |
| `ledger_test.js` | Copy-on-read, append with id and normalisation, every validation rejection, seed never mutated |
| `toolkit_test.js` | Each tool invoked directly: maths, unknown category, authorization gate, approved write, invalid amounts |
| `assistant_test.js` | The real `createAgent` driven by LangChain's scripted `fakeModel()`: multi-tool turn, `plannedSpend` round trip, write gate through `configurable`, empty answer, model error, the `[tool]` log lines |
| `reply_test.js` | Final-text extraction: string content, content blocks, pending tool calls, blank answers |
| `http_test.js` | 200 shape, prompt trimming, every 400 path, 502/503 mapping (including the `statusCode: 429` quota error from `@langchain/google`), no leakage of upstream errors, 404 |
| `settings_test.js` | Env defaults and the combined configuration error |

## 9. Screenshots

Captured live on 2026-12-07 against `gemini-3.5-flash-lite` (the model name printed in the startup banner), with the server started as `PORT=3105 npm start`. Each image shows the request, the status, the JSON response and the `[tool]` lines that request produced on stdout.

| File | Question | Result |
| --- | --- | --- |
| [00-terminal-tool-log.png](screenshots/00-terminal-tool-log.png) | Full server stdout for all three sessions | Every tool execution logged |
| [01-total-spending.png](screenshots/01-total-spending.png) | What is my total spending this month? | INR 13,500 |
| [02-food-cost.png](screenshots/02-food-cost.png) | What did food cost me? | INR 2,200 |
| [03-biggest-category.png](screenshots/03-biggest-category.png) | Which category eats most of my money? | Shopping, INR 5,500 (40.7%) |
| [04-budget-left.png](screenshots/04-budget-left.png) | What is left in my budget? | INR 6,500 of INR 20,000 |
| [05-afford-8000.png](screenshots/05-afford-8000.png) | Would an extra INR 8,000 purchase fit in my budget? | Exceeds by INR 1,500 |
| [06-cut-back-tips.png](screenshots/06-cut-back-tips.png) | Give me a few ways to cut back, based on where my money goes. | Tips built on the breakdown |
| [07-rent-not-recorded.png](screenshots/07-rent-not-recorded.png) | What have I paid in rent? | No rent category; lists the existing categories |
| [08-combined-two-tools.png](screenshots/08-combined-two-tools.png) | What is my biggest category and how much budget remains? | Two tools in one turn: Shopping INR 5,500, INR 6,500 left |
| [09-bonus-log-not-authorized.png](screenshots/09-bonus-log-not-authorized.png) | Please log INR 500 under food. | `not_authorized`, nothing saved |
| [10-bonus-log-authorized.png](screenshots/10-bonus-log-authorized.png) | Same request plus `"authorizeAddExpense": true` | Food INR 2,700, total INR 14,000, INR 6,000 left, memory-only notice |
| [11-invalid-empty-prompt.png](screenshots/11-invalid-empty-prompt.png) | `{"prompt":""}` | 400 `INVALID_REQUEST` |

The Gemini free-tier key is shared with other projects, so some first attempts hit the per-minute quota. Those requests correctly returned 503 `MODEL_BUSY`, which is visible in the terminal log. They were captured again on a fresh server so the in-memory ledger was back at the starter data. Case 06 was captured once more after the prompt was changed to say that `shareOfTotalPct` is a share of spending, not of the budget.

## 10. Known limits

- There is a single simulated month and a single user. There are no dates, so questions like "last week" cannot be answered.
- Category matching ignores case and extra spaces but does not handle synonyms or plurals. "groceries" is not treated as "food", and "foods" is reported as not recorded.
- Saving advice is the model's own judgement, based on the breakdown it receives. The figures inside the advice are verified; the advice itself is not.
