import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ToolMessage } from "langchain";
import { createToolTrace, describeOutcome } from "../lib/agent/toolTrace.js";

const fakeClock = () => {
  let tick = 0;
  return () => (tick += 5);
};

const requestFor = (name, args) => ({ toolCall: { id: "call-7", name, args }, tool: undefined });

describe("tool trace middleware", () => {
  it("prints a start line with the arguments and a finish line with the outcome", async () => {
    const lines = [];
    const trace = createToolTrace({ write: (line) => lines.push(line), clock: fakeClock() });
    const reply = new ToolMessage({ content: '{"status":"found"}', tool_call_id: "call-7", name: "check_stock" });

    const result = await trace.wrapToolCall(requestFor("check_stock", { productName: "Dell Inspiron" }), async () => reply);

    assert.equal(result, reply);
    assert.deepEqual(lines, [
      '[tool] running check_stock with {"productName":"Dell Inspiron"}',
      '[tool] check_stock finished in 5 ms and returned {"status":"found"}',
    ]);
  });

  it("logs a crash and hands the model an error ToolMessage instead of throwing", async () => {
    const lines = [];
    const trace = createToolTrace({ write: (line) => lines.push(line), clock: fakeClock() });

    const result = await trace.wrapToolCall(requestFor("tavily_search", { query: "asus vivobook price" }), async () => {
      throw new Error("socket hang up");
    });

    assert.ok(ToolMessage.isInstance(result));
    assert.equal(result.status, "error");
    assert.equal(result.tool_call_id, "call-7");
    assert.match(String(result.content), /unavailable/);
    assert.equal(lines[1], "[tool] tavily_search crashed after 5 ms: socket hang up");
  });
});

describe("describeOutcome", () => {
  const message = (content, status) => new ToolMessage({ content, tool_call_id: "x", name: "t", ...(status ? { status } : {}) });

  it("lists the URLs of web results", () => {
    const content = JSON.stringify({ results: [{ url: "https://a.example/p" }, { url: "https://b.example/q" }] });
    assert.equal(describeOutcome(message(content)), "got 2 web result(s): https://a.example/p | https://b.example/q");
  });

  it("surfaces an error payload such as Tavily's { error } response", () => {
    assert.equal(describeOutcome(message('{"error":"No search results found"}')), "reported an error: No search results found");
  });

  it("truncates long payloads", () => {
    const outcome = describeOutcome(message(JSON.stringify({ blob: "z".repeat(500) })));
    assert.ok(outcome.endsWith("..."));
    assert.ok(outcome.length < 260);
  });
});
