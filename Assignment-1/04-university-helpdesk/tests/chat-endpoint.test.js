import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { AIMessage } from "langchain";
import { MAX_PROMPT_CHARS } from "../src/web/chat-router.js";
import { buildServer } from "../src/web/server.js";

const fakeHelpdesk = () => {
  const calls = [];
  let behaviour = async () => ({ messages: [new AIMessage("Yes, the library is open until 10 PM.")] });
  return {
    calls,
    act: (fn) => {
      behaviour = fn;
    },
    invoke: async (input, options) => {
      calls.push({ input, options });
      return behaviour(input, options);
    }
  };
};

const helpdesk = fakeHelpdesk();
const logs = [];
const errors = [];
let server;
let baseUrl;

before(async () => {
  const app = buildServer({
    helpdesk,
    timeoutMs: 50,
    report: (line) => logs.push(line),
    reportError: (...parts) => errors.push(parts.join(" "))
  });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  helpdesk.calls.length = 0;
  logs.length = 0;
  errors.length = 0;
  helpdesk.act(async () => ({ messages: [new AIMessage("Yes, the library is open until 10 PM.")] }));
});

const ask = (body, { raw = false, path = "/helpdesk/chat" } = {}) =>
  fetch(baseUrl + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: raw ? body : JSON.stringify(body)
  });

describe("POST /helpdesk/chat validation", () => {
  const badBodies = [
    ["missing prompt", {}, "prompt is required"],
    ["numeric prompt", { prompt: 7 }, "prompt must be a string"],
    ["null prompt", { prompt: null }, "prompt must be a string"],
    ["empty prompt", { prompt: "" }, "prompt cannot be blank"],
    ["whitespace prompt", { prompt: " \n\t " }, "prompt cannot be blank"],
    ["oversized prompt", { prompt: "a".repeat(MAX_PROMPT_CHARS + 1) }, `prompt cannot be longer than ${MAX_PROMPT_CHARS} characters`],
    ["array body", ["Is the library open?"], "request body must be a JSON object"]
  ];

  for (const [label, body, message] of badBodies) {
    it(`400 invalid_request for ${label}, agent untouched`, async () => {
      const res = await ask(body);
      assert.equal(res.status, 400);
      assert.deepEqual(await res.json(), { error: { code: "invalid_request", message } });
      assert.equal(helpdesk.calls.length, 0);
    });
  }

  it("400 malformed_json for a body that is not JSON", async () => {
    const res = await ask('{"prompt": "library', { raw: true });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "malformed_json");
    assert.equal(helpdesk.calls.length, 0);
  });

  it("400 when the body is sent without a JSON content type", async () => {
    const res = await fetch(`${baseUrl}/helpdesk/chat`, { method: "POST", body: "prompt=hi" });
    assert.equal(res.status, 400);
    assert.equal(helpdesk.calls.length, 0);
  });
});

describe("POST /helpdesk/chat success", () => {
  it("returns only { response } and passes the trimmed prompt to the agent", async () => {
    const res = await ask({ prompt: "  Can I study in the library at 9 PM?  " });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { response: "Yes, the library is open until 10 PM." });

    const [{ input, options }] = helpdesk.calls;
    assert.deepEqual(input, { messages: [{ role: "user", content: "Can I study in the library at 9 PM?" }] });
    assert.equal(typeof options.configurable.requestId, "number");
    assert.ok(options.signal instanceof AbortSignal);
    assert.ok(options.recursionLimit > 0);
  });

  it("accepts a prompt exactly at the length limit", async () => {
    const res = await ask({ prompt: "b".repeat(MAX_PROMPT_CHARS) });
    assert.equal(res.status, 200);
  });

  it("logs a step outline for the request to the terminal", async () => {
    await ask({ prompt: "fees?" });
    assert.match(logs.at(-1), /^\[chat\] req#\d+ steps: ai \| tool runs: 0 \| \d+ ms$/);
  });
});

describe("POST /helpdesk/chat upstream problems", () => {
  it("502 with a generic message when the agent throws, real error only in the terminal", async () => {
    helpdesk.act(async () => {
      throw new Error("API key not valid: AIza-secret");
    });
    const res = await ask({ prompt: "When are exams?" });
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.equal(body.error.code, "upstream_failure");
    assert.doesNotMatch(JSON.stringify(body), /AIza|API key/);
    assert.match(errors.join("\n"), /API key not valid/);
  });

  it("504 when the agent does not finish before the timeout", async () => {
    helpdesk.act(
      (input, { signal }) =>
        new Promise((resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
        })
    );
    const res = await ask({ prompt: "When are exams?" });
    assert.equal(res.status, 504);
    assert.equal((await res.json()).error.code, "upstream_timeout");
  });

  it("502 when the run ends without a text answer", async () => {
    helpdesk.act(async () => ({
      messages: [new AIMessage({ content: "", tool_calls: [{ id: "x", name: "get_university_information", args: { topic: "fees" } }] })]
    }));
    const res = await ask({ prompt: "fees?" });
    assert.equal(res.status, 502);
    assert.equal((await res.json()).error.code, "upstream_failure");
  });
});

describe("other routes", () => {
  it("404 not_found JSON for unknown paths", async () => {
    const res = await ask({ prompt: "hi" }, { path: "/helpdesk/unknown" });
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error.code, "not_found");
  });

  it("buildServer refuses to start without an agent", () => {
    assert.throws(() => buildServer({ helpdesk: {} }), TypeError);
  });
});
