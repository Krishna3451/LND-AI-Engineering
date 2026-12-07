import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AIMessage, HumanMessage, ToolMessage } from "langchain";
import { countToolRuns, outlineSteps, readReply } from "../src/agent/reply-text.js";

const toolCall = { id: "c1", name: "get_university_information", args: { topic: "fees" } };

describe("readReply", () => {
  it("reads the closing AI message of a LangChain run", () => {
    const state = {
      messages: [
        new HumanMessage("When are fees due?"),
        new AIMessage({ content: "", tool_calls: [toolCall] }),
        new ToolMessage({ content: "RECORD [fees]: ...", tool_call_id: "c1" }),
        new AIMessage("  Fees are due on December 5.  ")
      ]
    };
    assert.equal(readReply(state), "Fees are due on December 5.");
  });

  it("joins text blocks and drops reasoning or other non-text blocks", () => {
    const state = {
      messages: [
        new AIMessage({
          content: [
            { type: "thinking", thinking: "internal notes" },
            { type: "text", text: "The library is open " },
            { type: "text", text: "until 10 PM." }
          ]
        })
      ]
    };
    assert.equal(readReply(state), "The library is open until 10 PM.");
  });

  it("accepts plain role/content objects", () => {
    assert.equal(readReply({ messages: [{ role: "assistant", content: "Hi there" }] }), "Hi there");
  });

  it("gives an empty string when the run did not end with a usable AI answer", () => {
    const cases = [
      undefined,
      {},
      { messages: [] },
      { messages: [new HumanMessage("hello")] },
      { messages: [new ToolMessage({ content: "RECORD [fees]: secret-ish", tool_call_id: "c1" })] },
      { messages: [new AIMessage({ content: "", tool_calls: [toolCall] })] },
      { messages: [new AIMessage({ content: "calling a tool", tool_calls: [toolCall] })] },
      { messages: [new AIMessage("   ")] }
    ];
    for (const state of cases) assert.equal(readReply(state), "");
  });
});

describe("run summaries for the terminal", () => {
  it("outline the message steps and count tool executions", () => {
    const state = {
      messages: [
        new HumanMessage("exams and fees?"),
        new AIMessage({ content: "", tool_calls: [toolCall, { ...toolCall, id: "c2" }] }),
        new ToolMessage({ content: "a", tool_call_id: "c1" }),
        new ToolMessage({ content: "b", tool_call_id: "c2" }),
        new AIMessage("done")
      ]
    };
    assert.equal(outlineSteps(state), "human > ai(2 tool calls) > tool > tool > ai");
    assert.equal(countToolRuns(state), 2);
    assert.equal(outlineSteps(undefined), "");
  });
});
