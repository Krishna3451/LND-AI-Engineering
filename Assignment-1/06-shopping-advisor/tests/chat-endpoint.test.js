import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { AIMessage, HumanMessage, ToolMessage } from "langchain";
import { PROMPT_MAX_CHARS } from "../lib/http/chatRequest.js";
import { createShoppingApp } from "../lib/http/app.js";

const scripted = { behaviour: null, received: [] };
const stubAdvisor = {
  invoke: async (input, config) => {
    scripted.received.push({ input, config });
    return scripted.behaviour(input);
  },
};
const logged = [];
const errors = [];

let server;
let baseUrl;

before(async () => {
  const app = createShoppingApp({
    advisor: stubAdvisor,
    log: (line) => logged.push(line),
    logError: (...parts) => errors.push(parts.join(" ")),
  });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  scripted.behaviour = () => ({ messages: [new AIMessage("default answer")] });
  scripted.received.length = 0;
  logged.length = 0;
  errors.length = 0;
});

const post = async (body, { raw = false, path = "/shopping/chat" } = {}) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: raw ? body : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
};

describe("POST /shopping/chat happy path", () => {
  it("returns only the final answer text under `response`", async () => {
    scripted.behaviour = () => ({
      messages: [
        new HumanMessage("Is the Dell Inspiron available?"),
        new AIMessage({ content: "", tool_calls: [{ id: "c1", name: "check_stock", args: { productName: "Dell Inspiron" } }] }),
        new ToolMessage({ content: '{"availability":"out of stock"}', tool_call_id: "c1", name: "check_stock" }),
        new AIMessage("Sorry, the Dell Inspiron is out of stock right now."),
      ],
    });

    const { status, json } = await post({ prompt: "  Is the Dell Inspiron available?  " });

    assert.equal(status, 200);
    assert.deepEqual(json, { response: "Sorry, the Dell Inspiron is out of stock right now." });
    assert.deepEqual(scripted.received[0].input, { messages: [{ role: "user", content: "Is the Dell Inspiron available?" }] });
    assert.ok(scripted.received[0].config.signal instanceof AbortSignal);
    assert.match(logged[0], /tools used: check_stock$/);
  });

  it("logs 'none' when the agent answered without tools", async () => {
    await post({ prompt: "What is an operating system?" });
    assert.match(logged[0], /tools used: none$/);
  });
});

describe("POST /shopping/chat validation (400)", () => {
  const badBodies = [
    ["a missing prompt", {}],
    ["a numeric prompt", { prompt: 60000 }],
    ["a whitespace-only prompt", { prompt: " \n\t " }],
    ["an over-long prompt", { prompt: "a".repeat(PROMPT_MAX_CHARS + 1) }],
    ["a JSON array body", ["prompt"]],
  ];

  for (const [label, body] of badBodies) {
    it(`rejects ${label} without calling the agent`, async () => {
      const { status, json } = await post(body);
      assert.equal(status, 400);
      assert.equal(json.error.type, "invalid_request");
      assert.ok(json.error.issues.length > 0);
      assert.equal(scripted.received.length, 0);
    });
  }

  it("names the offending field in the issue list", async () => {
    const { json } = await post({ prompt: "" });
    assert.deepEqual(json.error.issues, [{ field: "prompt", problem: "prompt cannot be empty or only whitespace" }]);
  });

  it("rejects malformed JSON with its own error type", async () => {
    const { status, json } = await post('{"prompt": "laptops under 60000"', { raw: true });
    assert.equal(status, 400);
    assert.equal(json.error.type, "malformed_json");
  });
});

describe("POST /shopping/chat upstream failures (5xx)", () => {
  it("returns 502 when the model or search provider throws", async () => {
    scripted.behaviour = () => {
      throw new Error("503 Service Unavailable");
    };
    const { status, json } = await post({ prompt: "Price of MacBook Air?" });
    assert.equal(status, 502);
    assert.equal(json.error.type, "advisor_unavailable");
    assert.doesNotMatch(json.error.message, /503/);
    assert.equal(errors.length, 1);
  });

  it("returns 504 when the agent run times out", async () => {
    scripted.behaviour = () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    };
    const { status, json } = await post({ prompt: "Price of MacBook Air?" });
    assert.equal(status, 504);
    assert.equal(json.error.type, "advisor_timeout");
  });

  it("returns 502 when the run ends without any text", async () => {
    scripted.behaviour = () => ({ messages: [new AIMessage({ content: [{ type: "text", text: "  " }] })] });
    const { status, json } = await post({ prompt: "Price of MacBook Air?" });
    assert.equal(status, 502);
    assert.equal(json.error.type, "empty_answer");
  });
});

describe("other routes", () => {
  it("answers unknown paths with a JSON 404", async () => {
    const { status, json } = await post({ prompt: "hi" }, { path: "/shopping/talk" });
    assert.equal(status, 404);
    assert.equal(json.error.type, "not_found");
  });
});
