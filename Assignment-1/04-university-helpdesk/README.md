# Campus Helpdesk Agent (Assignment 04)

Students ask a question in plain English and get a short answer that rests on the university's own records. A LangChain `createAgent` agent runs on Gemini (`ChatGoogle` from `@langchain/google`) and has exactly one tool, `get_university_information`. The tool reads a local list of six fictional policies. The model never sees that list in its instructions; it only sees what the tool returns, so an edit to the data changes the answers straight away. No Tavily, no web search.

## Quick start

Node 20 or newer, npm.

```bash
npm install
cp .env.example .env        # add your own Gemini key
npm start                   # http://localhost:3104
```

| Variable | Needed? | Default | What it does |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | yes | none | Google AI Studio key. Lives only in `.env`, which git ignores. |
| `GEMINI_MODEL` | no | `gemini-2.5-flash` | Any Gemini chat model that supports tool calling. |
| `PORT` | no | `3104` | HTTP port. |
| `HELPDESK_TIMEOUT_MS` | no | `45000` | How long one agent run may take before the request gets a 504. |

Environment variables are checked with Zod at startup. If the key is missing, the process prints which setting is wrong and exits with code 1 before it opens a port.

## The endpoint

`POST /helpdesk/chat` with a JSON body:

```json
{ "prompt": "Is the library still open if I show up at 9 PM?" }
```

On success you get the agent's final answer and nothing else:

```json
{ "response": "Yes. The library is open from 8 AM to 10 PM, so 9 PM is within opening hours." }
```

Every failure uses the same envelope, `{ "error": { "code": "...", "message": "..." } }`:

| Status | `code` | Cause |
| --- | --- | --- |
| 400 | `invalid_request` | `prompt` missing, not a string, blank after trimming, over 1500 characters, or the body is not a JSON object |
| 400 | `malformed_json` | Body could not be parsed as JSON |
| 413 | `payload_too_large` | Body over 8 kB |
| 502 | `upstream_failure` | Gemini or the agent threw (bad key, quota, network), or the run ended without a text answer |
| 504 | `upstream_timeout` | The run did not finish within `HELPDESK_TIMEOUT_MS` |
| 404 | `not_found` | Any other route |

On a 400 the agent is never called. On a 5xx the client gets a generic message, and the real error is printed to the server terminal.

### Try it with curl

```bash
CHAT=http://localhost:3104/helpdesk/chat
ask() { curl -s -X POST "$CHAT" -H 'Content-Type: application/json' -d "{\"prompt\":\"$1\"}"; echo; }

ask "Is the library still open if I show up at 9 PM?"            # yes, 8 AM to 10 PM
ask "What's the last date to pay my semester fees?"              # December 5
ask "My attendance is sitting at 70%. Am I okay?"                # no, the minimum is 75%
ask "When do end-term exams start, and when is the fee deadline?" # December 15 and December 5, two tool runs
ask "Can you tell me the Wi-Fi password for the hostel?"          # no record, no made-up password
ask "I have a 9.2 CGPA. Will I definitely get the scholarship?"   # eligible to apply, not guaranteed

# rejected before the agent runs
curl -s -i -X POST "$CHAT" -H 'Content-Type: application/json' -d '{"question":"library hours?"}'   # 400 prompt is required
curl -s -i -X POST "$CHAT" -H 'Content-Type: application/json' -d '{"prompt":""}'                  # 400 prompt cannot be blank
```

The model's wording changes from run to run. Check the facts in the answer and the `[tool]` lines in the terminal, not the exact sentences.

## How it is put together

```
src/
  main.js                  reads config, builds ChatGoogle + agent + Express app, listens
  config.js                Zod schema for environment variables
  campus/records.js        the brief's starter data, plus a small synonym vocabulary per topic
  campus/topic-index.js    term-based topic matcher (plain JavaScript, no AI)
  agent/lookup-tool.js     get_university_information: tool() + Zod schema + terminal log
  agent/instructions.js    system prompt (topic names and rules, never the policy text)
  agent/helpdesk.js        createAgent({ model, tools: [lookup], systemPrompt })
  agent/reply-text.js      pulls the final answer out of the run; step outline for logs
  web/chat-router.js       POST /chat: Zod body check, agent call, error mapping
  web/server.js            Express app, JSON parsing, 404 and error handlers
tests/                     node:test suites, offline
```

### Matching a topic

The tool receives whatever topic string the model chose, such as `"library closing time"`, `"end-term exams"` or `"hostel wifi password"`. `createTopicIndex` turns it into terms:

1. Lowercase it and keep only letter and digit runs, so punctuation and extra spaces disappear.
2. Join each pair of neighbouring words as well, so `end term`, `end-term` and `endterm` all yield `endterm`.
3. Singularise simple plurals (`exams` to `exam`, `libraries` to `library`).

Every term is then looked up in a `Map` built from each topic name plus a few synonyms (`tuition` for fees, `cgpa` and `merit` for scholarship, `submission` and `penalty` for assignments, and so on). Matching works on whole terms only, so `feedback` does not hit `fee`. All records the query touches are returned. A query that touches nothing gets a `NO RECORD` notice that lists the topics the university does have.

### The tool

| | |
| --- | --- |
| Name | `get_university_information` |
| Input | `{ topic: string }`, trimmed, 1 to 120 characters (Zod) |
| Found | `RECORD [fees]: The semester fee payment deadline is December 5.` |
| Not found | `NO RECORD: the university has no stored information about "hostel wifi password". Recorded topics are: ... Tell the student this is unavailable; do not guess.` |

The tool returns plain text, not JSON, because the model reads it as evidence. A wrong argument type such as `{ "topic": 42 }` fails Zod validation before the lookup runs. Passing validation does not mean a policy exists: an unknown topic still produces `NO RECORD`.

### The instructions

The system prompt is split into four headed parts: who the agent is, where facts come from, how to look things up, and how to answer. It names the tool and the six topics and asks for one call per topic, so a question about exams and fees leads to two calls. It also covers comparing the student's number against the rule (70% against a 75% minimum, 9 PM against opening hours), keeping "eligible to apply" separate from "guaranteed", and saying "no information" rather than inventing a password, rule or consequence. None of the policy sentences appear in the prompt. A test checks this.

### Getting the answer out

`readReply` looks only at the last message of the run. It has to be an AI message with no pending tool calls, and only its `text` content blocks are kept, so Gemini's thinking blocks and tool output never reach the client. If nothing is left, the route answers 502 instead of an empty 200.

## What the terminal shows

Each request gets a number. The router logs the prompt, the tool logs every execution, and the router logs a one-line outline of the run when it finishes:

```
[chat] req#4 prompt="When do end-term exams start, and when is the fee deadline?"
[tool] req#4 get_university_information topic="end-term exams" | matched: examination
[tool] req#4 get_university_information topic="fees" | matched: fees
[chat] req#4 steps: human > ai(2 tool calls) > tool > tool > ai | tool runs: 2 | 1912 ms
[chat] req#5 prompt="Can you tell me the Wi-Fi password for the hostel?"
[tool] req#5 get_university_information topic="hostel wifi password" | matched: nothing (no record)
[chat] req#5 steps: human > ai(1 tool call) > tool > ai | tool runs: 1 | 1204 ms
```

The `[tool]` line is written inside the tool callback, so it only appears when LangChain actually runs the tool, not when the model merely mentions it. The request number reaches the tool through the agent's run config (`configurable.requestId`). The topics and timings above are illustrative.

## Tests

```bash
npm test     # node --test, no network and no API key needed
```

| File | What it covers |
| --- | --- |
| `tests/topic-index.test.js` | starter data intact, term building, synonyms, plurals, case and spacing, unknown topics, no partial-word hits, multi-topic queries, swapped-in data |
| `tests/lookup-tool.test.js` | tool name, description and schema; `tool.invoke` for a known topic, an unknown topic, request-tagged logging, and Zod rejections (`42`, missing, blank, too long) with no log line |
| `tests/reply-text.test.js` | final-answer extraction from LangChain messages and plain objects, dropping non-text blocks, runs that end on a tool call; step outline and tool-run count |
| `tests/chat-endpoint.test.js` | the Express app on a random port with a stand-in agent: every 400 case, the 200 body shape, 502 without leaking the error, 504 on timeout, 502 for an empty answer, 404 |
| `tests/agent-wiring.test.js` | real `createAgent` driven by LangChain's `fakeModel()`: two tool calls for a two-topic question, the NO RECORD path, the system prompt sent first and free of policy text |

## Screenshots

Captured on 2026-12-07 against the running server (`gemini-3.5-flash-lite`, as printed in the startup line). Each request screenshot shows the curl call, the HTTP status, the response body and the server lines logged during that request. No key appears in any of them.

| File | Request | Result |
| --- | --- | --- |
| [00-terminal-tool-log.png](screenshots/00-terminal-tool-log.png) | the whole server session | every `[chat]` and `[tool]` line for questions 01–06, run in order in one session (req#4 shows two tool runs; req#5, the Wi-Fi question, shows none). The 400 case never reaches the agent, so it logs nothing. |
| [01-library-9pm.png](screenshots/01-library-9pm.png) | "Is the library still open if I show up at 9 PM?" | open 8 AM to 10 PM, so yes; one `library` lookup |
| [02-fee-last-date.png](screenshots/02-fee-last-date.png) | "What's the last date to pay my semester fees?" | December 5; one `fees` lookup |
| [03-attendance-70.png](screenshots/03-attendance-70.png) | "My attendance is sitting at 70%. Am I okay?" | below the 75% minimum; one `attendance` lookup |
| [04-exams-plus-fees.png](screenshots/04-exams-plus-fees.png) | "When do end-term exams start, and when is the fee deadline?" | December 15 and December 5; two `[tool]` lines (examination, fees) |
| [05-hostel-wifi.png](screenshots/05-hostel-wifi.png) | "Can you tell me the Wi-Fi password for the hostel?" | the helpdesk has no information, ask the university office. The model saw the topic was not on record and made no lookup; no password was invented. |
| [06-cgpa-9-2.png](screenshots/06-cgpa-9-2.png) | "I have a 9.2 CGPA. Will I definitely get the scholarship?" | eligible to apply, not guaranteed; one `scholarship` lookup |
| [07-wrong-field-400.png](screenshots/07-wrong-field-400.png) | `{"question":"library hours?"}` | 400 `invalid_request`, "prompt is required"; agent not called |
