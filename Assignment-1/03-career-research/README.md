# Skill Gap Scout — Assignment 03

A search-grounded career research agent. Send it a student profile and it:

- runs live Tavily searches for the target role, experience level and location
- has Gemini compare what employers ask for with the student's skills
- returns one Markdown report with a market snapshot, strengths, ranked gaps, a week-by-week roadmap, portfolio projects and the sources it used

Built with Express 5, LangChain `createAgent()`, `@langchain/google` (`ChatGoogle`) and `@langchain/tavily` (`TavilySearch`).

---

## Quick start

```bash
npm install
cp .env.example .env      # add your own keys
npm start                 # http://localhost:3103
npm test                  # offline: no network, no keys
```

| Variable | Needed | Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | yes | Google AI Studio key |
| `TAVILY_API_KEY` | yes | Tavily key |
| `GEMINI_MODEL` | no | defaults to `gemini-2.5-flash` |
| `PORT` | no | defaults to `3103` |

If a key is missing, the process prints which variable is missing and exits with code 1. Key values are never printed.

Requires Node.js 20 or later (developed on Node 26).

---

## The endpoint

### `POST /career/analyze`

```json
{
  "targetRole": "Backend Developer",
  "currentSkills": ["JavaScript", "Node.js", "Express", "MongoDB"],
  "experienceLevel": "Fresher",
  "location": "India",
  "weeksAvailable": 6
}
```

| Field | Rule |
| --- | --- |
| `targetRole` | required string, 1–100 characters after trimming |
| `currentSkills` | required array of strings. `[]` is allowed and means a beginner. Max 40 items of 1–60 characters. Duplicates are removed (case-insensitive) |
| `experienceLevel` | required string, 1–60 characters |
| `location` | required string, 1–100 characters |
| `weeksAvailable` | **bonus**, optional whole number from 1 to 52, default `4`. `"6"`, `2.5` and `null` are rejected |

**Success: `200`**

```json
{ "response": "## Market snapshot\n- Observed: ... [1]\n...\n## Sources\n1. <title> — https://..." }
```

**Failure: always `{ "error": { "code", "message", "issues?" } }`**

| Status | `code` | When |
| --- | --- | --- |
| 400 | `INVALID_PROFILE` | One or more fields are wrong. `issues` lists every problem as `{ field, message }`, not only the first one |
| 400 | `MALFORMED_JSON` | The body is not valid JSON |
| 413 | `BODY_TOO_LARGE` | The body is over 32 KB |
| 404 | `NOT_FOUND` | Any other route |
| 502 | `AGENT_FAILED` | Gemini or the agent loop threw an error (bad key, quota, network) |
| 502 | `NO_RESEARCH` | The model wrote an answer without calling search. The answer is discarded |
| 502 | `EMPTY_ANSWER` | The final model message had no text |
| 503 | `SEARCH_UNAVAILABLE` | Every search attempt failed, so no report is produced |
| 504 | `AGENT_TIMEOUT` | The run took longer than 150 s |
| 500 | `INTERNAL_ERROR` | Anything unexpected |

Clients only see the `message`. The underlying cause is written to the server terminal.

---

## Try it

```bash
URL=http://localhost:3103/career/analyze
```

**Frontend role with React skills.** Expect a frontend-specific roadmap.

```bash
curl -s $URL -H 'Content-Type: application/json' -d '{
  "targetRole": "Frontend Engineer",
  "currentSkills": ["JavaScript", "React", "Tailwind CSS"],
  "experienceLevel": "Intern",
  "location": "Hyderabad, India"
}'
```

**Backend role with Node.js skills.** Expect a backend-specific roadmap.

```bash
curl -s $URL -H 'Content-Type: application/json' -d '{
  "targetRole": "Backend Engineer",
  "currentSkills": ["Node.js", "TypeScript", "PostgreSQL", "Redis"],
  "experienceLevel": "Junior (1 year)",
  "location": "Singapore"
}'
```

**AI Engineer with no AI skills.** Expect a plan that starts from the basics.

```bash
curl -s $URL -H 'Content-Type: application/json' -d '{
  "targetRole": "AI Engineer",
  "currentSkills": ["Java", "Git"],
  "experienceLevel": "Final-year student",
  "location": "Chennai, India"
}'
```

**A different location, plus the `weeksAvailable` bonus.** Expect Toronto-focused queries and a 10-week roadmap split into five two-week blocks.

```bash
curl -s $URL -H 'Content-Type: application/json' -d '{
  "targetRole": "Backend Engineer",
  "currentSkills": ["Node.js", "TypeScript", "PostgreSQL", "Redis"],
  "experienceLevel": "Junior (1 year)",
  "location": "Toronto, Canada",
  "weeksAvailable": 10
}'
```

**A complete beginner on a short timeline.** Expect `currentSkills: []` and a 2-week plan at a compressed pace.

```bash
curl -s $URL -H 'Content-Type: application/json' -d '{
  "targetRole": "QA Automation Engineer",
  "currentSkills": [],
  "experienceLevel": "Career switcher",
  "location": "Remote (EU)",
  "weeksAvailable": 2
}'
```

**Missing `targetRole`.** Expect `400`.

```bash
curl -s $URL -H 'Content-Type: application/json' -d '{
  "currentSkills": ["Python"], "experienceLevel": "Fresher", "location": "Pune, India"
}'
# {"error":{"code":"INVALID_PROFILE","message":"Invalid career profile: targetRole is required","issues":[{"field":"targetRole","message":"is required"}]}}
```

**Search failure.** Start a second server with a bad Tavily key. Expect `503 SEARCH_UNAVAILABLE` and `x failed` lines in the terminal.

```bash
TAVILY_API_KEY=tvly-invalid PORT=3104 npm start
curl -s http://localhost:3104/career/analyze -H 'Content-Type: application/json' -d '{
  "targetRole": "Cloud Engineer", "currentSkills": ["Linux"], "experienceLevel": "Fresher", "location": "Dublin, Ireland"
}'
```

This works because `dotenv` does not overwrite variables that are already set in the shell.

---

## Inside the agent

### Request lifecycle

1. **Validate** (`app/profile.js`). A zod schema parses the body, trims strings, removes duplicate skills and reports every issue in one pass. Invalid requests never reach the model.
2. **Brief** (`app/brief.js`). The profile becomes a *candidate card*. Every user value is written with `JSON.stringify`, so a value that contains a newline or a fake instruction stays inside its quotes and cannot add a new line to the card. The card also lists the roadmap blocks worked out by `app/timeline.js`.
3. **Agent loop** (`app/scout.js`). `createAgent({ model, tools: [TavilySearch], systemPrompt, middleware: [searchLedger] })` is built once at startup. Each request calls `agent.invoke` with a request id in the runtime `context`, a recursion limit of 20 and a 150 s `AbortSignal`.
4. **Search ledger** (`app/searchLedger.js`). A `createMiddleware` `wrapToolCall` hook sits around every Tavily execution. It:
   - logs the execution
   - enforces a budget of 5 searches per request, which also covers parallel tool calls
   - rewrites the raw Tavily JSON into compact evidence the model can read
   - attaches structured data to the `ToolMessage.artifact`
5. **Verdict** (`runScout`). The server reads the artifacts back from `result.messages`:
   - no search was attempted → `502 NO_RESEARCH`
   - every search failed → `503 SEARCH_UNAVAILABLE`
   - otherwise, only the text of the **final AI message** is used. Tool messages and the message array are never returned
6. **Citations** (`app/citations.js`). The draft report is turned into the final `response`.

### Citation keys instead of model-written URLs

The model never sees a full URL. Each Tavily result is shown to it as `[S:1a2b3c] Title`, followed by the site, the publish date and an excerpt. The key is the first six hex characters of the SHA-1 of the URL. The model cites these keys. Afterwards, `finalizeReport`:

- renumbers the keys it recognises as `[1]`, `[2]`, … in order of first use. It also accepts the forms Gemini produced in live runs: `[S:aaaaaa, bbbbbb]`, where only the first key has the prefix, `(S:aaaaaa)` and bare `S:aaaaaa`
- builds the `## Sources` list from the URLs that Tavily actually returned for those keys
- drops keys that match no result
- removes any link the model typed itself unless search returned that exact URL, and adds a "Citation check" note when it removes something
- adds an "Evidence note" when there are fewer than 3 sources, when some searches failed, or when every search came back empty

This means a fabricated link cannot appear in `response`, even if the model ignores the prompt.

### Search failure policy

| What happened | Result |
| --- | --- |
| At least one search returned results | `200`. The report notes any failed searches or thin evidence |
| Searches ran but all returned *no results* | `200`. The report starts by saying nothing is backed by retrieved data |
| Every search attempt *failed* (bad key, outage, quota) | `503 SEARCH_UNAVAILABLE`. No report is produced, so nothing ungrounded is presented as research |
| The model never searched | `502 NO_RESEARCH` |

`TavilySearch` does not throw when it fails: it returns `{ "error": "..." }`. The ledger tells "No search results found" apart from real errors and gives the model an explicit `FAILED` or `NO RESULTS` message, so a failure cannot pass as an ordinary result.

### Tool and model configuration

- **`TavilySearch`**: `maxResults: 6`, `searchDepth: "advanced"` (richer excerpts for picking out requirements), `topic: "general"`, no Tavily answer and no raw page content. `timeRange` is not fixed in code. The prompt asks the model to pass `"year"`, so the model can still widen the range when results are thin.
- **`ChatGoogle`**: model from `GEMINI_MODEL`, `temperature: 0.4`, `maxRetries: 2`.
- **System prompt**: a five-step workflow (plan → search → read → compare → write), a set of evidence rules (cite keys, never type URLs, no invented numbers or employers, label Observed vs Recommendation, disclose failed or thin searches) and a fixed five-heading report skeleton. Retrieved text is labelled as untrusted evidence in both the prompt and every tool message.

### The `weeksAvailable` bonus

`planTimeline(weeks)` decides the roadmap structure in code rather than leaving it to the model:

| Weeks | Blocks |
| --- | --- |
| 1–6 | one block per week |
| 7–12 | two-week blocks |
| 13–52 | at most six phases, e.g. 52 weeks → `Weeks 1-9`, …, `Weeks 46-52` |

`paceFor(weeks)` adds a pace hint to the card: *compressed* for under 4 weeks, *steady* for up to 8 and *extended* beyond that. The model must use exactly the listed blocks as its roadmap sub-headings.

---

## Reading the terminal

Every Tavily execution writes `[tool]` lines to stdout. Failures go to stderr. Each line includes the search number within the request and the request id:

Real lines from the screenshot runs:

```
[http] req=b5df7105 analyze role="Backend Engineer" level="Junior (1 year)" location="Toronto, Canada" skills=4 weeks=10
[tool] tavily_search #1 req=b5df7105 -> query="Backend Engineer hiring Toronto Canada"
[tool] tavily_search #1 req=b5df7105 <- 6 results in 4.4s [recruitingfromscratch.com, ca.linkedin.com, ziprecruiter.com, toronto.ca.expertini.com]
[tool] tavily_search #2 req=b5df7105 -> query="Junior Backend Engineer job requirements Toronto skills"
[tool] tavily_search #2 req=b5df7105 <- 6 results in 2.3s [ziprecruiter.com, ca.talent.com, careerbeacon.com, ca.linkedin.com, facebook.com, querentia.com]
[http] req=b5df7105 200 in 22.9s searches ok=3 empty=0 failed=0 sources=18 cited=6

[tool] tavily_search #1 req=e2427b85 x failed after 0.8s: Error 401: Unauthorized: missing or invalid API key.
[http] req=e2427b85 503 SEARCH_UNAVAILABLE: Job-market search failed, so no grounded analysis could be produced. ...
```

`->` marks a search starting, `<-` a search finishing (with the domains it found), `x` a failure and `skipped` a call over the budget. Anything that looks like a Tavily key in an error message is redacted before it is logged. When the model sends several searches in one turn they run in parallel, so their `<-` lines can arrive out of order (screenshot 02 shows this).

When Tavily rejects a request, `@langchain/tavily` itself also prints a raw `Response { status: 401, headers: ... }` object. That comes from a debug `console.log` in the library's `TavilySearchAPIWrapper` (screenshot 08 shows it). It contains only response headers, never the request's `Authorization` header.

---

## Tests

`npm test` runs `node --test` on `tests/*_test.js`. Nothing goes over the network: the HTTP tests use a loopback port only.

| File | Covers |
| --- | --- |
| `config_test.js` | env defaults, missing-key message, port validation |
| `profile_test.js` | trimming and de-duplication, empty skills, required fields, collecting all issues, item-level paths, `weeksAvailable` limits and types |
| `timeline_test.js` | block sizes for 1, 4, 7 and 52 weeks, pace labels |
| `brief_test.js` | candidate card contents, beginner flag, newline-injection quoting, prompt rules |
| `citations_test.js` | evidence tally, key renumbering (including the `[S:a, b]` form Gemini wrote live), invented keys and links removed, fallback source list, thin/empty evidence notes, Tavily payload parsing and redaction |
| `search_ledger_test.js` | a **real `createAgent` loop** with `fakeModel()` from `@langchain/core/testing` and a real `TavilySearch` whose `apiWrapper` is faked: `[tool]` log lines, URL-free evidence for the model, failure handling, parallel-call budget |
| `scout_test.js` | end-to-end `runScout`: final text only, Sources built from search, the bonus timeline reaches the model, `NO_RESEARCH`, `SEARCH_UNAVAILABLE`, empty-results note, `AGENT_FAILED`, `AGENT_TIMEOUT`, `EMPTY_ANSWER`, reasoning and Gemini thought blocks ignored |
| `http_test.js` | 200 body shape, 400 variants, 502/503/504 pass-through without leaking causes, 500, 404 |

---

## Screenshots

Captured live on 2026-12-07 against Gemini (`gemini-3.5-flash-lite`, as printed by the server at boot) and the real Tavily API. The server was started with `PORT=3103 npm start`. Each screenshot shows the request, the HTTP status, the response body and the server log lines (`[tool]` executions) for that request. All files are in `screenshots/`:

| File | Scenario | Result |
| --- | --- | --- |
| `01-frontend-react-hyderabad.png` | Frontend Engineer, React skills, Hyderabad | `200`: frontend roadmap, React listed as a strength, 2 searches, 6 cited sources |
| `02-backend-node-singapore.png` | Backend Engineer, Node.js skills, Singapore | `200`: backend roadmap, 3 parallel searches, 8 cited sources |
| `03-ai-engineer-no-ai-skills.png` | AI Engineer from Java/Git, Chennai | `200`: beginner-friendly plan that starts with Python fundamentals |
| `04-toronto-location-10-weeks.png` | Backend profile in Toronto with `weeksAvailable: 10` | `200`: Toronto-specific queries, 10-week roadmap in five 2-week blocks (bonus) |
| `05-beginner-2-week-compressed.png` | Empty `currentSkills`, Remote (EU), `weeksAvailable: 2` | `200`: "start fresh" strengths, 2-week compressed roadmap (bonus) |
| `06-missing-target-role-400.png` | No `targetRole` | `400 INVALID_PROFILE` |
| `07-bad-skills-and-weeks-400.png` | `currentSkills` as a string and `weeksAvailable: 0` | `400` listing both issues |
| `08-search-failure-503.png` | Second server on port 3113 with `TAVILY_API_KEY=tvly-invalid` | `503 SEARCH_UNAVAILABLE`: three `x failed ... 401` tool lines, no report |
| `00-terminal-tool-log.png` | Full terminal session of the port-3103 server for cases 01–07 | Every `[tool]` line. The `502`/`504` lines are Gemini free-tier quota or "high demand" errors, which were retried |

---

## Project layout

```
app/
  main.js          wiring: env → ChatGoogle + TavilySearch → agent → Express
  config.js        env parsing (no secrets logged)
  http.js          Express app, error envelope, request logging
  profile.js       zod request schema
  timeline.js      roadmap blocks and pace for weeksAvailable
  brief.js         system prompt and candidate card
  scout.js         createAgent + runScout verdicts
  searchLedger.js  wrapToolCall middleware: logging, budget, evidence keys
  citations.js     evidence tally, citation resolution, link policing, Sources
tests/             node:test suites (*_test.js) plus shared fakes in support.js
```
