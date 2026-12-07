import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fakeModel } from "@langchain/core/testing";
import { AIMessage, HumanMessage, ToolMessage } from "langchain";
import { buildScout } from "../app/scout.js";
import { sourceKey } from "../app/searchLedger.js";
import { fakeTavily, posting, recordingLog } from "./support.js";

const run = (agent, requestId = "req00001") =>
  agent.invoke({ messages: [new HumanMessage("profile")] }, { context: { requestId } });

const toolMessages = (state) => state.messages.filter((message) => ToolMessage.isInstance(message));

describe("search ledger middleware inside a real createAgent loop", () => {
  it("executes Tavily, logs a [tool] line per search and hands the model keyed, URL-free evidence", async () => {
    const log = recordingLog();
    const search = fakeTavily(() => ({ results: [posting("ux-1"), posting("ux-2")] }));
    const model = fakeModel()
      .respondWithTools([{ name: "tavily_search", args: { query: "UX designer jobs Lisbon" }, id: "c1" }])
      .respond(new AIMessage("done"));

    const state = await run(buildScout({ model, searchTool: search.tool, log }));

    assert.deepEqual(search.queries, ["UX designer jobs Lisbon"]);
    const [message] = toolMessages(state);
    assert.match(message.content, new RegExp(`\\[${sourceKey(posting("ux-1").url)}\\] Posting ux-1`));
    assert.doesNotMatch(message.content, /https?:\/\//);
    assert.equal(message.artifact.outcome, "ok");
    assert.equal(message.artifact.sources[1].url, posting("ux-2").url);
    const toolLines = log.lines.filter((line) => line.includes("[tool]"));
    assert.equal(toolLines.length, 2);
    assert.equal(toolLines[0], 'info [tool] tavily_search #1 req=req00001 -> query="UX designer jobs Lisbon"');
    assert.match(toolLines[1], /#1 req=req00001 <- 2 results in \d+\.\ds \[jobs\.example\.org\]/);
  });

  it("turns a failing search into an explicit FAILED message and an error log line", async () => {
    const log = recordingLog();
    const search = fakeTavily(() => {
      throw new Error("Request failed with status 401");
    });
    const model = fakeModel()
      .respondWithTools([{ name: "tavily_search", args: { query: "QA engineer Dubai" } }])
      .respond(new AIMessage("disclosed"));

    const state = await run(buildScout({ model, searchTool: search.tool, log }));

    const [message] = toolMessages(state);
    assert.equal(message.artifact.outcome, "failed");
    assert.match(message.content, /FAILED/);
    assert.ok(log.lines.some((line) => /^error \[tool\] tavily_search #1 .* x failed after .*401/.test(line)));
  });

  it("numbers parallel searches and skips the ones over budget without calling Tavily", async () => {
    const log = recordingLog();
    const search = fakeTavily((query) => ({ results: [posting(query.replace(/\s+/g, "-"))] }));
    const calls = ["one", "two", "three"].map((query, index) => ({ name: "tavily_search", args: { query }, id: `p${index}` }));
    const model = fakeModel().respondWithTools(calls).respond(new AIMessage("ok"));

    const state = await run(buildScout({ model, searchTool: search.tool, log, maxSearches: 2 }));

    assert.equal(search.queries.length, 2);
    const outcomes = toolMessages(state).map((message) => [message.artifact.ordinal, message.artifact.outcome]);
    assert.deepEqual(outcomes.sort(), [[1, "ok"], [2, "ok"], [3, "skipped"]]);
    assert.ok(log.lines.some((line) => line.includes("#3 req=req00001 skipped: budget of 2 searches already used")));
  });
});
