import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AIMessage, HumanMessage, ToolMessage } from "langchain";
import { finalReply } from "../src/agent/reply.js";

describe("finalReply", () => {
  it("returns trimmed text from a plain string answer", () => {
    assert.equal(finalReply([new HumanMessage("q"), new AIMessage("  INR 13,500 in total.  ")]), "INR 13,500 in total.");
  });

  it("joins text blocks and skips non-text blocks", () => {
    const answer = new AIMessage({
      content: [
        { type: "reasoning", reasoning: "internal" },
        { type: "text", text: "Food cost " },
        { type: "text", text: "INR 2,200." },
      ],
    });
    assert.equal(finalReply([answer]), "Food cost INR 2,200.");
  });

  it("refuses an AI message that is still asking for tools", () => {
    const pending = new AIMessage({ content: "", tool_calls: [{ id: "1", name: "get_total_expenses", args: {} }] });
    assert.equal(finalReply([pending]), null);
  });

  it("refuses a history that ends with a tool result", () => {
    assert.equal(finalReply([new ToolMessage({ content: "{}", tool_call_id: "1" })]), null);
  });

  it("refuses blank or missing input", () => {
    assert.equal(finalReply([new AIMessage("   ")]), null);
    assert.equal(finalReply([]), null);
    assert.equal(finalReply(undefined), null);
  });
});
