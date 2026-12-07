import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AIMessage, fakeModel, ToolMessage, tool } from "langchain";
import { z } from "zod";
import { buildAdvisor } from "../lib/agent/advisor.js";
import { finalReply, toolsUsed } from "../lib/agent/finalReply.js";
import { ADVISOR_INSTRUCTIONS } from "../lib/agent/instructions.js";
import { createToolTrace } from "../lib/agent/toolTrace.js";

const stubWebSearch = (queries) =>
  tool(
    async ({ query }) => {
      queries.push(query);
      return {
        query,
        results: [{ title: "Vivobook 16 listing", url: "https://shop.example/vivobook-16", content: "Rs 58,990" }],
      };
    },
    { name: "tavily_search", description: "stub web search", schema: z.object({ query: z.string() }) },
  );

const ask = (advisor, prompt) => advisor.invoke({ messages: [{ role: "user", content: prompt }] });

describe("advisor agent with a scripted model", () => {
  it("runs a store lookup and a web search in one turn and ends with plain text", async () => {
    const lines = [];
    const queries = [];
    const model = fakeModel()
      .respondWithTools([
        { name: "search_product", args: { productName: "ASUS Vivobook" } },
        { name: "tavily_search", args: { query: "ASUS Vivobook 16GB price India" } },
      ])
      .respond(new AIMessage("Store: INR 55,000. Online: about Rs 58,990 (https://shop.example/vivobook-16)."));

    const advisor = buildAdvisor({ model, webSearch: stubWebSearch(queries), trace: createToolTrace({ write: (l) => lines.push(l) }) });
    const state = await ask(advisor, "Compare the ASUS Vivobook with prices online");

    assert.equal(finalReply(state), "Store: INR 55,000. Online: about Rs 58,990 (https://shop.example/vivobook-16).");
    assert.deepEqual(toolsUsed(state).sort(), ["search_product", "tavily_search"]);
    assert.deepEqual(queries, ["ASUS Vivobook 16GB price India"]);

    const storeResult = state.messages.find((m) => ToolMessage.isInstance(m) && m.name === "search_product");
    assert.equal(JSON.parse(storeResult.content).product.storePriceINR, 55000);

    assert.equal(lines.filter((line) => line.startsWith("[tool] running")).length, 2);
    assert.ok(lines.some((line) => line.includes("got 1 web result(s): https://shop.example/vivobook-16")));
    assert.equal(model.callCount, 2);
  });

  it("answers a general question without touching any tool", async () => {
    const lines = [];
    const model = fakeModel().respond(new AIMessage("An operating system manages a computer's hardware and software."));
    const advisor = buildAdvisor({ model, webSearch: stubWebSearch([]), trace: createToolTrace({ write: (l) => lines.push(l) }) });

    const state = await ask(advisor, "What is an operating system?");

    assert.match(finalReply(state), /operating system/);
    assert.deepEqual(toolsUsed(state), []);
    assert.deepEqual(lines, []);
  });

  it("sends the advisor instructions and all five tools to the model", async () => {
    const model = fakeModel().respond(new AIMessage("ok"));
    const boundNames = new Set();
    const realBindTools = model.bindTools.bind(model);
    model.bindTools = (tools, options) => {
      tools.forEach((bound) => boundNames.add(bound.name));
      return realBindTools(tools, options);
    };
    const advisor = buildAdvisor({ model, webSearch: stubWebSearch([]), trace: createToolTrace({ write: () => {} }) });
    await ask(advisor, "hi");

    assert.equal(model.calls[0].messages[0].text, ADVISOR_INSTRUCTIONS);
    assert.deepEqual([...boundNames].sort(), ["check_stock", "filter_products", "quote_bundle", "search_product", "tavily_search"]);
  });
});

describe("finalReply", () => {
  it("joins text blocks and skips non-text blocks", () => {
    const last = new AIMessage({
      content: [
        { type: "text", text: "The MacBook Air " },
        { type: "text", text: "costs INR 90,000." },
      ],
    });
    assert.equal(finalReply({ messages: [last] }), "The MacBook Air costs INR 90,000.");
  });

  it("returns null when the run ends on a tool call, a tool message or blank text", () => {
    const pending = new AIMessage({ content: "", tool_calls: [{ id: "1", name: "check_stock", args: {} }] });
    const toolOnly = new ToolMessage({ content: "{}", tool_call_id: "1", name: "check_stock" });
    assert.equal(finalReply({ messages: [pending] }), null);
    assert.equal(finalReply({ messages: [toolOnly] }), null);
    assert.equal(finalReply({ messages: [new AIMessage("   ")] }), null);
    assert.equal(finalReply(undefined), null);
  });
});
