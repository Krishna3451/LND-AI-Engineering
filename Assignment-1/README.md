# Assignment 1 (Week 1): six Express + Gemini apps

Each folder is a standalone Node.js service with its own README, `.env.example` and offline tests. Ports run from 3101 to 3106, so all six can run at once.

| # | App | Endpoint | Built with | Keys | Port | Tests |
| --- | --- | --- | --- | --- | --- | ---: |
| 01 | [Support Reply Drafter](01-customer-support/) | `POST /support/reply` | `@google/genai` | Gemini | 3101 | 69 |
| 02 | [Mock Interview Grader](02-interview-evaluator/) | `POST /interview/evaluate` | LangChain `ChatGoogle`, `invoke()` | Gemini | 3102 | 53 |
| 03 | [Skill Gap Scout](03-career-research/) | `POST /career/analyze` | `createAgent` + `TavilySearch` | Gemini, Tavily | 3103 | 58 |
| 04 | [Campus Helpdesk Agent](04-university-helpdesk/) | `POST /helpdesk/chat` | `createAgent` + 1 lookup tool | Gemini | 3104 | 49 |
| 05 | [Expense Assistant](05-expense-assistant/) | `POST /expenses/chat` | `createAgent` + JS ledger tools | Gemini | 3105 | 76 |
| 06 | [Shopping Advisor Agent](06-shopping-advisor/) | `POST /shopping/chat` | `createAgent` + catalogue tools + Tavily | Gemini, Tavily | 3106 | 61 |

## Shared conventions

- Bad input returns `400` with every problem listed at once, under `{ "error": { "code", "message", ... } }`.
- Model or search failures return `502`, `503` or `504`. Model errors and raw stack traces are never sent to the client.
- Agent apps print one `[tool] ...` line per tool call to the server terminal, which provides the tool-call evidence for submission.
- Any arithmetic (budgets, totals, timelines) happens in JavaScript, never in the model.

## Extras beyond the brief

- 02: optional `referenceAnswer` to grade against
- 03: optional `weeksAvailable`; the roadmap blocks are planned in code
- 05: `add_expense`, allowed only when the request sends `"authorizeAddExpense": true`; `get_budget_status` accepts a planned spend
- 06: `quote_bundle` totals several items with quantities against a budget
